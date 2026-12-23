import { and, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";

import { GroupError } from "../../lib/group/types";
import {
  computeBalances,
  latestPaymentKey,
  settlementList,
  type GroupState,
  type SettleMember,
  type SettlementItem,
  type SettlementPayment,
  validatePartialPayment,
} from "../../lib/settlement";
import { nowUtc } from "../columns";
import { newId } from "../ids";
import { expenseShares, groupMembers, groups, settlementPayments, transactions } from "../schema";
import type { AnyDb } from "../seed";

export type SettlementPaymentRow = typeof settlementPayments.$inferSelect;
export type TransactionRow = typeof transactions.$inferSelect;

export type GroupSettlementRow = {
  memberId: string;
  isMe: boolean;
  paid: number;
  owed: number;
  balance: number;
  /** Still to settle (absolute post-payment balance). */
  remaining: number;
  fullyPaid: boolean;
};

/** A settlement item; `amount === remaining`. Fully paid members stay in the list with `remaining: 0`. */
export type GroupSettlementItem = SettlementItem & {
  memberId: string;
  direction: "pay_to_me" | "pay_from_me";
  totalAmount: number;
  paidAmount: number;
  remaining: number;
  fullyPaid: boolean;
};

export type GroupSettlementSummary = { rows: GroupSettlementRow[]; items: GroupSettlementItem[] };

export type MemberExpense = { transaction: TransactionRow; paidByMe: boolean; myShare: number };

/** What one other member still has to settle with me. Negative: they owe me. Positive: I owe them. */
export type OpenBalance = { groupId: string; memberId: string; name: string; balance: number };

/**
 * `balances(group_id, member_id, balance)` of every group in one aggregated query, with the same maths as
 * `computeBalances` + `settlementList`: balance = paid - owed + payments made - payments received.
 */
const balancesCte = sql`
    WITH deltas(group_id, member_id, delta) AS (
      SELECT t.group_id, t.paid_by_member_id, t.amount
      FROM ${transactions} t
      WHERE t.type = 'expense' AND t.deleted_at IS NULL AND t.group_id IS NOT NULL AND t.paid_by_member_id IS NOT NULL
      UNION ALL
      SELECT t.group_id, s.member_id, -s.amount
      FROM ${expenseShares} s
      JOIN ${transactions} t ON t.id = s.transaction_id
      WHERE s.deleted_at IS NULL AND t.type = 'expense' AND t.deleted_at IS NULL
        AND t.group_id IS NOT NULL AND t.paid_by_member_id IS NOT NULL
      UNION ALL
      SELECT p.group_id, p.member_id, CASE WHEN p.direction = 'pay_to_me' THEN p.amount ELSE -p.amount END
      FROM ${settlementPayments} p
      WHERE p.deleted_at IS NULL AND p.paid_at IS NOT NULL
      UNION ALL
      SELECT p.group_id, me.id, CASE WHEN p.direction = 'pay_to_me' THEN -p.amount ELSE p.amount END
      FROM ${settlementPayments} p
      JOIN ${groupMembers} me ON me.group_id = p.group_id AND me.is_me = 1 AND me.deleted_at IS NULL
      WHERE p.deleted_at IS NULL AND p.paid_at IS NOT NULL
    ),
    balances AS (
      SELECT group_id, member_id, SUM(delta) AS balance FROM deltas GROUP BY group_id, member_id
    )
`;

export function createSettlementRepository(db: AnyDb) {
  async function requireGroup(groupId: string) {
    const rows = await db
      .select({ id: groups.id })
      .from(groups)
      .where(and(eq(groups.id, groupId), isNull(groups.deleted_at)));
    if (rows.length === 0) throw new GroupError("not_found");
  }

  /** Live members: Tôi first, then insertion order. */
  async function orderedMembers(groupId: string) {
    const rows = await db
      .select({ id: groupMembers.id, is_me: groupMembers.is_me })
      .from(groupMembers)
      .where(and(eq(groupMembers.group_id, groupId), isNull(groupMembers.deleted_at)))
      .orderBy(sql`rowid`);
    return [...rows].sort((a, b) => Number(b.is_me) - Number(a.is_me));
  }

  /** Live members, expenses (with ids) and payments of a group, ready for the pure settlement logic. */
  async function getGroupState(groupId: string): Promise<GroupState> {
    await requireGroup(groupId);
    const memberRows = await db
      .select({ id: groupMembers.id, name: groupMembers.name, is_me: groupMembers.is_me })
      .from(groupMembers)
      .where(and(eq(groupMembers.group_id, groupId), isNull(groupMembers.deleted_at)))
      .orderBy(sql`rowid`);
    const members: SettleMember[] = [...memberRows]
      .sort((a, b) => Number(b.is_me) - Number(a.is_me))
      .map((m) => ({ id: m.id, name: m.name, isMe: m.is_me }));
    const me = members.find((m) => m.isMe);
    const txns = await db
      .select({ id: transactions.id, amount: transactions.amount, paidBy: transactions.paid_by_member_id })
      .from(transactions)
      .where(
        and(eq(transactions.group_id, groupId), eq(transactions.type, "expense"), isNull(transactions.deleted_at)),
      );
    const shares = txns.length
      ? await db
          .select({
            transaction_id: expenseShares.transaction_id,
            member_id: expenseShares.member_id,
            amount: expenseShares.amount,
          })
          .from(expenseShares)
          .where(
            and(
              inArray(
                expenseShares.transaction_id,
                txns.map((t) => t.id),
              ),
              isNull(expenseShares.deleted_at),
            ),
          )
      : [];
    const sharesOf = new Map<string, Record<string, number>>();
    for (const s of shares) {
      const rec = sharesOf.get(s.transaction_id) ?? {};
      rec[s.member_id] = (rec[s.member_id] ?? 0) + Number(s.amount);
      sharesOf.set(s.transaction_id, rec);
    }
    const expenses: GroupState["expenses"] = txns
      .filter((t) => t.paidBy)
      .map((t) => ({
        id: t.id,
        paidBy: t.paidBy as string,
        amount: Number(t.amount),
        shares: sharesOf.get(t.id) ?? {},
      }));

    const paymentRows = await db
      .select()
      .from(settlementPayments)
      .where(and(eq(settlementPayments.group_id, groupId), isNull(settlementPayments.deleted_at)));
    const payments: SettlementPayment[] = me
      ? paymentRows.map((p) =>
          p.direction === "pay_to_me"
            ? { from: p.member_id, to: me.id, amount: Number(p.amount), paidAt: p.paid_at }
            : { from: me.id, to: p.member_id, amount: Number(p.amount), paidAt: p.paid_at },
        )
      : [];

    return { members, expenses, payments };
  }

  async function summary(groupId: string): Promise<GroupSettlementSummary> {
    const { members, expenses, payments } = await getGroupState(groupId);
    const me = members.find((m) => m.isMe);
    const settleMembers = members;
    const balances = computeBalances({ members: settleMembers, expenses, payments });
    const isMe = new Map(members.map((m) => [m.id, m.isMe ?? false]));
    const items: GroupSettlementItem[] = [];
    if (me) {
      const live = settlementList(settleMembers, balances);
      const byMember = new Map(live.map((i) => [i.from === me.id ? i.to : i.from, i]));
      const paidTo = new Map<string, number>(); // member paid me
      const paidFrom = new Map<string, number>(); // I paid member
      for (const p of payments) {
        if (p.to === me.id) paidTo.set(p.from, (paidTo.get(p.from) ?? 0) + p.amount);
        else paidFrom.set(p.to, (paidFrom.get(p.to) ?? 0) + p.amount);
      }
      for (const m of settleMembers) {
        if (m.id === me.id) continue;
        const item = byMember.get(m.id);
        const toMe = paidTo.get(m.id) ?? 0;
        const fromMe = paidFrom.get(m.id) ?? 0;
        if (item) {
          const direction = item.to === me.id ? "pay_to_me" : "pay_from_me";
          const paidAmount = direction === "pay_to_me" ? toMe : fromMe;
          items.push({
            ...item,
            memberId: m.id,
            direction,
            totalAmount: item.amount + paidAmount,
            paidAmount,
            remaining: item.amount,
            fullyPaid: false,
          });
        } else if (toMe > 0 || fromMe > 0) {
          const direction = toMe >= fromMe ? "pay_to_me" : "pay_from_me";
          const paidAmount = direction === "pay_to_me" ? toMe : fromMe;
          items.push({
            from: direction === "pay_to_me" ? m.id : me.id,
            to: direction === "pay_to_me" ? me.id : m.id,
            amount: 0,
            memberId: m.id,
            direction,
            totalAmount: paidAmount,
            paidAmount,
            remaining: 0,
            fullyPaid: true,
          });
        }
      }
    }
    return {
      rows: balances.map((b) => {
        const fullyPaid = items.some((i) => i.memberId === b.memberId && i.fullyPaid);
        return { ...b, isMe: isMe.get(b.memberId) ?? false, remaining: Math.abs(b.balance), fullyPaid };
      }),
      items,
    };
  }

  return {
    getGroupSummary: summary,
    getGroupState,

    /**
     * "Còn được nhận": sum of "m trả Tôi" amounts across all live groups (integer VND, not month-scoped).
     */
    async totalReceivable(): Promise<number> {
      const rows = (await (db as any).all(sql`
        ${balancesCte}
        SELECT COALESCE(SUM(-b.balance), 0) AS total
        FROM balances b
        JOIN ${groups} g ON g.id = b.group_id AND g.deleted_at IS NULL
        JOIN ${groupMembers} m ON m.id = b.member_id AND m.group_id = b.group_id AND m.deleted_at IS NULL AND m.is_me = 0
        WHERE b.balance < 0
          AND EXISTS (
            SELECT 1 FROM ${groupMembers} me
            WHERE me.group_id = b.group_id AND me.is_me = 1 AND me.deleted_at IS NULL
          )
      `)) as { total: number | null }[];
      return Number(rows[0]?.total ?? 0);
    },

    /** Every balance other members still have with me, across all live groups, in member order (one query). */
    async listOpenBalances(): Promise<OpenBalance[]> {
      const rows = (await (db as any).all(sql`
        ${balancesCte}
        SELECT b.group_id AS groupId, b.member_id AS memberId, m.name AS name, b.balance AS balance
        FROM balances b
        JOIN ${groups} g ON g.id = b.group_id AND g.deleted_at IS NULL
        JOIN ${groupMembers} m ON m.id = b.member_id AND m.group_id = b.group_id AND m.deleted_at IS NULL AND m.is_me = 0
        WHERE b.balance <> 0
          AND EXISTS (
            SELECT 1 FROM ${groupMembers} me
            WHERE me.group_id = b.group_id AND me.is_me = 1 AND me.deleted_at IS NULL
          )
        ORDER BY m.rowid
      `)) as OpenBalance[];
      return rows.map((r) => ({ ...r, balance: Number(r.balance) }));
    },

    /** Records that `memberId` paid me (balance < 0) or I paid them (balance > 0). Partial payments are allowed. */
    async markPaid(groupId: string, memberId: string, amount: number): Promise<SettlementPaymentRow> {
      await requireGroup(groupId);
      const members = await orderedMembers(groupId);
      const member = members.find((m) => m.id === memberId);
      if (!member || member.is_me) throw new GroupError("member_not_found");
      const { rows } = await summary(groupId);
      const balance = rows.find((r) => r.memberId === memberId)?.balance ?? 0;
      const check = validatePartialPayment(amount, Math.abs(balance));
      if (!check.ok) {
        if (check.reason === "nothing_remaining") throw new GroupError("nothing_to_settle", { reason: check.reason });
        throw new GroupError("invalid_amount", { reason: check.reason });
      }
      const now = nowUtc();
      const id = newId();
      await db.insert(settlementPayments).values({
        id,
        created_at: now,
        updated_at: now,
        group_id: groupId,
        member_id: memberId,
        amount,
        currency: "VND",
        direction: balance < 0 ? "pay_to_me" : "pay_from_me",
        paid_at: now,
      });
      const out = await db.select().from(settlementPayments).where(eq(settlementPayments.id, id));
      return out[0];
    },

    /** Live payments of a member in a group, newest first (one indexed query). */
    async listPayments(groupId: string, memberId: string): Promise<SettlementPaymentRow[]> {
      await requireGroup(groupId);
      return db
        .select()
        .from(settlementPayments)
        .where(
          and(
            eq(settlementPayments.group_id, groupId),
            isNull(settlementPayments.deleted_at),
            eq(settlementPayments.member_id, memberId),
          ),
        )
        .orderBy(desc(settlementPayments.paid_at), desc(sql`rowid`));
    },

    /** The newest live payment per member and direction in a group, keyed by `latestPaymentKey` (one indexed query). */
    async latestPayments(groupId: string): Promise<Map<string, SettlementPaymentRow>> {
      const rows = await db
        .select()
        .from(settlementPayments)
        .where(and(eq(settlementPayments.group_id, groupId), isNull(settlementPayments.deleted_at)))
        .orderBy(desc(settlementPayments.paid_at), desc(sql`rowid`));
      const latest = new Map<string, SettlementPaymentRow>();
      for (const row of rows) {
        const key = latestPaymentKey(row.member_id, row.direction);
        if (!latest.has(key)) latest.set(key, row);
      }
      return latest;
    },

    /** Undo: soft-deletes one payment. Other payments are untouched. */
    async undoPayment(paymentId: string): Promise<void> {
      const rows = await db
        .select({ id: settlementPayments.id })
        .from(settlementPayments)
        .where(and(eq(settlementPayments.id, paymentId), isNull(settlementPayments.deleted_at)));
      if (rows.length === 0) throw new GroupError("payment_not_found");
      const now = nowUtc();
      await db
        .update(settlementPayments)
        .set({ deleted_at: now, updated_at: now })
        .where(eq(settlementPayments.id, paymentId));
    },

    /** Live group expenses the member paid or has a share in, newest first. `myShare` is that member's share. */
    async listMemberExpenses(groupId: string, memberId: string): Promise<MemberExpense[]> {
      await requireGroup(groupId);
      const shareRows = await db
        .select({ transaction_id: expenseShares.transaction_id, amount: expenseShares.amount })
        .from(expenseShares)
        .where(and(eq(expenseShares.member_id, memberId), isNull(expenseShares.deleted_at)));
      const shareOf = new Map(shareRows.map((s) => [s.transaction_id, Number(s.amount)]));
      const ids = [...shareOf.keys()];
      const rows = await db
        .select()
        .from(transactions)
        .where(
          and(
            eq(transactions.group_id, groupId),
            eq(transactions.type, "expense"),
            isNull(transactions.deleted_at),
            or(eq(transactions.paid_by_member_id, memberId), ids.length ? inArray(transactions.id, ids) : sql`0`),
          ),
        )
        .orderBy(desc(transactions.occurred_at), desc(sql`rowid`));
      return rows.map((t) => ({
        transaction: t,
        paidByMe: t.paid_by_member_id === memberId,
        myShare: shareOf.get(t.id) ?? 0,
      }));
    },
  };
}

export type SettlementRepository = ReturnType<typeof createSettlementRepository>;
