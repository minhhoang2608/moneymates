import { and, asc, desc, eq, gte, isNotNull, isNull, lt, sql, type SQL } from "drizzle-orm";

import { DEFAULT_CATEGORIES } from "../../lib/category/defaults";
import type { Currency } from "../../lib/currency";
import type { RecapExpense } from "../../lib/group/tripRecap";
import { GroupError } from "../../lib/group/types";
import { monthBounds } from "../../lib/history/filter";
import {
  buildMonthSummary,
  dayBounds,
  monthKeyFor,
  previousMonthKey,
  type HomeMonthSummary,
} from "../../lib/stats/homeCalendar";
import { splitByAmount, splitByPercent, splitEqual, type SplitResult } from "../../lib/split";
import { convertGroupBuckets, type GroupBucket, type Unconverted } from "../../lib/stats/fxTotals";
import type { MyShare } from "../../lib/stats/monthTotals";
import { nowUtc } from "../columns";
import { newId } from "../ids";
import { category, customCurrencies, expenseShares, groupMembers, groups, transactions } from "../schema";
import type { AnyDb } from "../seed";
import {
  billColumns,
  checkBill,
  deleteBillItems,
  insertBillItems,
  loadBill,
  restoreBillItems,
  type ExpenseBillInput,
} from "./expenseBill";
import { createSettlementRepository } from "./settlementRepository";
import { createTransactionRepository, type TransactionSource } from "./transactionRepository";

export type ExpenseShareRow = typeof expenseShares.$inferSelect;
export type GroupExpenseListRow = typeof transactions.$inferSelect & { share_count: number };
export type GroupExpenseFilter = { payerMemberId?: string; search?: string };
export type SplitMode = "equal" | "amount" | "percent";

/** equal → `{memberId}`, amount → `{memberId, amount}`, percent → `{memberId, bp}` (10000 = 100%). */
export type ShareInput = { memberId: string; amount?: number; bp?: number };

export type NewGroupExpense = {
  groupId: string;
  /** Integer in the smallest unit of the group currency (VND: đồng), > 0. */
  amount: number;
  payerMemberId: string;
  splitMode: SplitMode;
  shares: ShareInput[];
  /** Any parseable date; stored as ISO UTC. */
  occurredAt: string;
  categoryId?: string;
  note?: string;
  /** Defaults to "manual". */
  source?: TransactionSource;
  /** Raw QR payload for `source: "qr"`; defaults to null. */
  qrData?: string | null;
  /** Receipt image for `source: "receipt"`; defaults to null. */
  attachmentUri?: string | null;
  /** Photo attached in the form (bill or user-picked); defaults to null. */
  photoUri?: string | null;
  /**
   * Item list of a split by item; needs `splitMode: "amount"` with the computed shares. In a patch, `null` removes it,
   * and leaving it out keeps it only while the split itself is unchanged.
   */
  bill?: ExpenseBillInput | null;
};

/** Narrows the spending of a group. `date` is a Vietnam-local day `YYYY-MM-DD`. */
export type GroupSpentFilter = { categoryId?: string; payerMemberId?: string; date?: string };
export type GroupSpentKey = "category" | "payer" | "day";
/** `key` is a category id, a member id or a Vietnam-local day. `total` is integer VND. */
export type GroupSpentPart = { key: string; total: number; count: number };

export type GroupExpensePatch = Partial<Omit<NewGroupExpense, "groupId">>;

const OTHER_CATEGORY = DEFAULT_CATEGORIES.find((c) => c.name === "Khác" && c.type === "expense")!.id;
const MODES: string[] = ["equal", "amount", "percent"];

const liveTxn = isNull(transactions.deleted_at);
const liveShare = isNull(expenseShares.deleted_at);
const liveMember = isNull(groupMembers.deleted_at);

function invalidSplit(r: Extract<SplitResult, { ok: false }>): GroupError {
  return new GroupError("invalid_split", {
    reason: r.reason,
    diff: r.reason === "percentNot100" ? r.diffBp : r.diff,
  });
}

function checkAmount(amount: unknown): number {
  if (typeof amount !== "number" || !Number.isSafeInteger(amount) || amount <= 0) {
    throw new GroupError("invalid_amount");
  }
  return amount;
}

function checkOccurredAt(value: unknown): string {
  const ms = typeof value === "string" || typeof value === "number" ? new Date(value).getTime() : NaN;
  if (Number.isNaN(ms)) throw new GroupError("invalid_split", { reason: "invalid_occurred_at" });
  return new Date(ms).toISOString();
}

export function createGroupExpenseRepository(db: AnyDb) {
  /** Live members of a group in display order: Tôi first, then insertion order. */
  async function orderedMembers(groupId: string): Promise<{ id: string; is_me: boolean }[]> {
    const rows = await db
      .select({ id: groupMembers.id, is_me: groupMembers.is_me })
      .from(groupMembers)
      .where(and(eq(groupMembers.group_id, groupId), liveMember))
      .orderBy(sql`rowid`);
    return [...rows].sort((a, b) => Number(b.is_me) - Number(a.is_me));
  }

  async function requireGroupExpense(id: string) {
    const rows = await db
      .select()
      .from(transactions)
      .where(and(eq(transactions.id, id), liveTxn));
    const row = rows[0];
    if (!row || !row.group_id || !row.split_mode) throw new GroupError("not_group_expense");
    return row;
  }

  /** Validates members and computes shares + stored raw values. */
  function computeShares(
    amount: number,
    mode: SplitMode,
    inputs: ShareInput[],
    members: { id: string }[],
    payerId: string,
  ): { memberId: string; amount: number; value: number | null }[] {
    const ids = new Set(members.map((m) => m.id));
    if (!ids.has(payerId)) throw new GroupError("invalid_payer");
    if (inputs.length === 0) throw new GroupError("invalid_split", { reason: "no_shares", diff: 0 });
    for (const s of inputs) if (!ids.has(s.memberId)) throw new GroupError("invalid_share_member");
    if (new Set(inputs.map((s) => s.memberId)).size !== inputs.length) {
      throw new GroupError("invalid_split", { reason: "duplicate_member", diff: 0 });
    }
    const order = new Map(members.map((m, i) => [m.id, i]));
    const sorted = [...inputs].sort((a, b) => order.get(a.memberId)! - order.get(b.memberId)!);
    const valueOf = new Map<string, number | null>();
    let result: SplitResult;
    try {
      if (mode === "equal") {
        for (const s of sorted) valueOf.set(s.memberId, null);
        result = splitEqual(
          amount,
          sorted.map((s) => s.memberId),
        );
      } else if (mode === "amount") {
        for (const s of sorted) valueOf.set(s.memberId, s.amount ?? NaN);
        result = splitByAmount(
          amount,
          sorted.map((s) => ({ memberId: s.memberId, amount: s.amount as number })),
        );
      } else {
        for (const s of sorted) valueOf.set(s.memberId, s.bp ?? NaN);
        result = splitByPercent(
          amount,
          sorted.map((s) => ({ memberId: s.memberId, bp: s.bp as number })),
        );
      }
    } catch {
      throw new GroupError("invalid_split", { reason: "invalid_value", diff: 0 });
    }
    if (!result.ok) throw invalidSplit(result);
    return result.shares.map((s) => ({ ...s, value: valueOf.get(s.memberId) ?? null }));
  }

  function shareRows(txnId: string, rows: { memberId: string; amount: number; value: number | null }[], now: string) {
    return rows.map((r) => ({
      id: newId(),
      created_at: now,
      updated_at: now,
      transaction_id: txnId,
      member_id: r.memberId,
      amount: r.amount,
      value: r.value,
    }));
  }

  async function getShares(txnId: string): Promise<ExpenseShareRow[]> {
    const rows = await db
      .select({ share: expenseShares, is_me: groupMembers.is_me })
      .from(expenseShares)
      .innerJoin(groupMembers, eq(groupMembers.id, expenseShares.member_id))
      .where(and(eq(expenseShares.transaction_id, txnId), liveShare))
      .orderBy(sql`group_members.rowid`);
    return rows.sort((a, b) => Number(b.is_me) - Number(a.is_me)).map((r) => r.share);
  }

  async function ownCurrencies(): Promise<Currency[]> {
    const rows = await db
      .select({ code: customCurrencies.code, name: customCurrencies.name, decimals: customCurrencies.decimals })
      .from(customCurrencies)
      .where(isNull(customCurrencies.deleted_at));
    return rows.map((c): Currency => ({ code: c.code, nameVi: c.name, minorDigits: c.decimals === 2 ? 2 : 0 }));
  }

  /**
   * My live share of live group expenses in [from, to), summed in SQL per (group, key) in the group's own currency.
   * `key` is a SQL expression (day, month, category…); without it everything of a group is one bucket.
   */
  async function myBuckets(from: string, to: string, key?: SQL): Promise<GroupBucket[]> {
    const keyExpr = key ?? sql<string>`''`;
    const q = db
      .select({
        groupId: groups.id,
        currency: groups.currency,
        rate: groups.exchange_rate,
        key: sql<string>`${keyExpr}`,
        total: sql<number>`coalesce(sum(${expenseShares.amount}), 0)`,
      })
      .from(expenseShares)
      .innerJoin(transactions, eq(transactions.id, expenseShares.transaction_id))
      .innerJoin(groupMembers, eq(groupMembers.id, expenseShares.member_id))
      .innerJoin(groups, and(eq(groups.id, transactions.group_id), isNull(groups.deleted_at)))
      .where(myShareWhere(from, to));
    const rows = key ? await q.groupBy(groups.id, key) : await q.groupBy(groups.id);
    return rows.map((r) => ({
      groupId: r.groupId,
      currency: r.currency,
      rate: r.rate ?? null,
      key: String(r.key),
      amount: Number(r.total),
    }));
  }

  /** `convertGroupBuckets`, loading the custom currencies only when a foreign group is involved. */
  async function convertBuckets(rows: GroupBucket[]) {
    const foreign = rows.some((r) => r.currency !== "VND" && r.rate !== null);
    return convertGroupBuckets(rows, foreign ? await ownCurrencies() : []);
  }

  const VN_DAY = sql`strftime('%Y-%m-%d', ${transactions.occurred_at}, '+7 hours')`;
  const VN_MONTH = sql`strftime('%Y-%m', ${transactions.occurred_at}, '+7 hours')`;

  /** My share per (VN day, category), converted to VND bucket by bucket. Same sums as the month totals. */
  async function mySharesInRange(from: string, to: string): Promise<MyShare[]> {
    const rows = await myBuckets(from, to, sql`${VN_DAY} || '|' || coalesce(${transactions.category_id}, '')`);
    const { totals } = await convertBuckets(rows);
    return [...totals.entries()]
      .map(([key, amount]) => {
        const [day, cat] = key.split("|");
        return { amount, occurredAt: dayBounds(day).from, categoryId: cat || null };
      })
      .filter((s) => s.amount !== 0)
      .sort((a, b) => a.occurredAt.localeCompare(b.occurredAt));
  }

  async function mySharesInMonth(month: string): Promise<MyShare[]> {
    const { from, to } = monthBounds(month);
    return mySharesInRange(from, to);
  }

  /** Amounts of groups without a rate in [from, to), per group in the group's currency. */
  async function myUnconvertedInRange(from: string, to: string): Promise<Unconverted[]> {
    return (await convertBuckets(await myBuckets(from, to))).unconverted;
  }

  /** Live expenses of one group, narrowed down. Served by `transactions_group_id_deleted_at_idx`. */
  function spentWhere(groupId: string, { categoryId, payerMemberId, date }: GroupSpentFilter) {
    const day = date ? dayBounds(date) : null;
    return and(
      eq(transactions.group_id, groupId),
      liveTxn,
      eq(transactions.type, "expense"),
      categoryId ? eq(transactions.category_id, categoryId) : undefined,
      payerMemberId ? eq(transactions.paid_by_member_id, payerMemberId) : undefined,
      day ? gte(transactions.occurred_at, day.from) : undefined,
      day ? lt(transactions.occurred_at, day.to) : undefined,
    );
  }
  const spentTotal = sql<number>`coalesce(sum(${transactions.amount}), 0)`;
  const spentCount = sql<number>`count(*)`;

  /** Where-clause shared by the Home aggregates: my live share of live group expenses in [from, to). */
  const myShareWhere = (from: string, to: string) =>
    and(
      liveShare,
      liveTxn,
      isNotNull(transactions.group_id),
      eq(groupMembers.is_me, true),
      eq(transactions.type, "expense"),
      gte(transactions.occurred_at, from),
      lt(transactions.occurred_at, to),
    );

  /**
   * My share of a VN local month `YYYY-MM`, summed per category in SQL. `occurredAt` is the start of the month,
   * so the rows feed the same pure stats functions as `mySharesInMonth`.
   */
  async function myCategoryTotalsInMonth(month: string): Promise<MyShare[]> {
    const { from, to } = monthBounds(month);
    const rows = await myBuckets(from, to, sql`coalesce(${transactions.category_id}, '')`);
    const { totals } = await convertBuckets(rows);
    return [...totals.entries()].map(([cat, amount]) => ({ amount, occurredAt: from, categoryId: cat || null }));
  }

  /** My converted share of a month plus what groups without a rate hold (one aggregated query). */
  async function myShareSum(month: string): Promise<{ total: number; unconverted: Unconverted[] }> {
    const { from, to } = monthBounds(month);
    const { totals, unconverted } = await convertBuckets(await myBuckets(from, to));
    return { total: totals.get("") ?? 0, unconverted };
  }

  async function getMonthDetail(
    year: number,
    month: number,
  ): Promise<{ dayTotals: Record<number, number>; unconverted: Unconverted[] }> {
    const { from, to } = monthBounds(monthKeyFor(year, month));
    const { totals, unconverted } = await convertBuckets(
      await myBuckets(from, to, sql`strftime('%d', ${transactions.occurred_at}, '+7 hours')`),
    );
    const dayTotals: Record<number, number> = {};
    for (const [day, total] of totals) if (total > 0) dayTotals[Number(day)] = total;
    return { dayTotals, unconverted };
  }

  return {
    async createGroupExpense(input: NewGroupExpense) {
      const amount = checkAmount(input.amount);
      if (!MODES.includes(input.splitMode)) throw new GroupError("invalid_split", { reason: "mode" });
      const occurred_at = checkOccurredAt(input.occurredAt);
      const groupRows = await db
        .select({ id: groups.id, currency: groups.currency })
        .from(groups)
        .where(and(eq(groups.id, input.groupId), isNull(groups.deleted_at)));
      if (groupRows.length === 0) throw new GroupError("not_found");
      const members = await orderedMembers(input.groupId);
      const computed = computeShares(amount, input.splitMode, input.shares, members, input.payerMemberId);
      const bill = input.bill
        ? checkBill(input.bill, { amount, splitMode: input.splitMode, memberIds: members.map((m) => m.id) })
        : null;
      const now = nowUtc();
      const id = newId();
      (db as any).transaction((tx: any) => {
        tx.insert(transactions)
          .values({
            id,
            created_at: now,
            updated_at: now,
            type: "expense",
            amount,
            currency: groupRows[0].currency,
            category_id: input.categoryId ?? OTHER_CATEGORY,
            note: (input.note ?? "").trim(),
            occurred_at,
            group_id: input.groupId,
            paid_by_member_id: input.payerMemberId,
            split_mode: input.splitMode,
            source: input.source ?? "manual",
            qr_data: input.qrData ?? null,
            attachment_uri: input.attachmentUri ?? null,
            photo_uri: input.photoUri ?? null,
            ...billColumns(bill),
          })
          .run();
        tx.insert(expenseShares)
          .values(shareRows(id, computed, now))
          .run();
        if (bill) insertBillItems(tx, id, bill, now);
      });
      const rows = await db.select().from(transactions).where(eq(transactions.id, id));
      return rows[0];
    },

    /**
     * Updates a group expense. The shares are always recomputed from the split module.
     * Without new `shares`, equal/percent reuse the stored members and values; amount mode needs new parts.
     */
    async updateGroupExpense(txnId: string, patch: GroupExpensePatch) {
      const current = await requireGroupExpense(txnId);
      const amount = patch.amount !== undefined ? checkAmount(patch.amount) : current.amount;
      const mode = (patch.splitMode ?? current.split_mode) as SplitMode;
      if (!MODES.includes(mode)) throw new GroupError("invalid_split", { reason: "mode" });
      const payer = patch.payerMemberId ?? (current.paid_by_member_id as string);
      const members = await orderedMembers(current.group_id as string);

      let inputs = patch.shares;
      if (!inputs) {
        if (mode !== current.split_mode) throw new GroupError("invalid_split", { reason: "needs_shares", diff: 0 });
        const stored = await getShares(txnId);
        if (mode === "amount") {
          if (amount !== current.amount) throw new GroupError("invalid_split", { reason: "needs_shares", diff: 0 });
          inputs = stored.map((s) => ({ memberId: s.member_id, amount: s.amount }));
        } else if (mode === "percent") {
          inputs = stored.map((s) => ({ memberId: s.member_id, bp: s.value as number }));
        } else {
          inputs = stored.map((s) => ({ memberId: s.member_id }));
        }
      }
      const computed = computeShares(amount, mode, inputs, members, payer);
      const bill = patch.bill
        ? checkBill(patch.bill, { amount, splitMode: mode, memberIds: members.map((m) => m.id) })
        : null;
      // A stored item list only describes the split it was saved with: any other split drops it.
      let keepBill = false;
      if (patch.bill === undefined && mode === "amount" && amount === current.amount) {
        const before = new Map((await getShares(txnId)).map((s) => [s.member_id, Number(s.amount)]));
        keepBill = before.size === computed.length && computed.every((s) => before.get(s.memberId) === s.amount);
      }
      const now = nowUtc();
      const set: Partial<typeof transactions.$inferInsert> = {
        updated_at: now,
        amount,
        split_mode: mode,
        paid_by_member_id: payer,
        ...(keepBill ? {} : billColumns(bill)),
      };
      if (patch.occurredAt !== undefined) set.occurred_at = checkOccurredAt(patch.occurredAt);
      if (patch.note !== undefined) set.note = patch.note.trim();
      if (patch.categoryId !== undefined) set.category_id = patch.categoryId;
      (db as any).transaction((tx: any) => {
        tx.update(transactions).set(set).where(eq(transactions.id, txnId)).run();
        tx.update(expenseShares)
          .set({ deleted_at: now, updated_at: now })
          .where(and(eq(expenseShares.transaction_id, txnId), liveShare))
          .run();
        tx.insert(expenseShares)
          .values(shareRows(txnId, computed, now))
          .run();
        if (!keepBill) deleteBillItems(tx, txnId, now);
        if (bill) insertBillItems(tx, txnId, bill, now);
      });
      const rows = await db.select().from(transactions).where(eq(transactions.id, txnId));
      return rows[0];
    },

    /**
     * Soft-deletes a live group expense with its bill items. Shares and settlement payments stay untouched, so
     * restore is exact.
     */
    async softDeleteExpense(id: string): Promise<void> {
      const row = await requireGroupExpense(id);
      let now = nowUtc();
      // Restore finds the items by this timestamp: keep it apart from an edit made in the same millisecond.
      if (now <= row.updated_at) now = new Date(new Date(row.updated_at).getTime() + 1).toISOString();
      (db as any).transaction((tx: any) => {
        tx.update(transactions).set({ deleted_at: now, updated_at: now }).where(eq(transactions.id, id)).run();
        deleteBillItems(tx, id, now);
      });
    },

    /** Undo of `softDeleteExpense`. Throws `not_found` when the row is not a deleted group expense. */
    async restoreExpense(id: string): Promise<void> {
      const rows = await db.select().from(transactions).where(eq(transactions.id, id));
      const row = rows[0];
      if (!row || !row.group_id || !row.split_mode || !row.deleted_at) throw new GroupError("not_found");
      const deletedAt = row.deleted_at;
      const now = nowUtc();
      (db as any).transaction((tx: any) => {
        tx.update(transactions).set({ deleted_at: null, updated_at: now }).where(eq(transactions.id, id)).run();
        restoreBillItems(tx, id, deletedAt, now);
      });
    },

    /** Items, fee, tax and discount of an expense split by item, in saved order; null when it has none. */
    getBill: (id: string) => loadBill(db, id),

    /** Live shares of an expense, Tôi first then member order. */
    getShares,

    /** Sum of live expenses of a group (integer VND). */
    async groupTotal(groupId: string): Promise<number> {
      const rows = await db
        .select({ total: sql<number>`coalesce(sum(${transactions.amount}), 0)` })
        .from(transactions)
        .where(and(eq(transactions.group_id, groupId), liveTxn, eq(transactions.type, "expense")));
      return Number(rows[0]?.total ?? 0);
    },

    /** What a group spent (whole amounts, not my share) and the number of expenses. */
    async spentInGroup(groupId: string, filter: GroupSpentFilter = {}): Promise<{ total: number; count: number }> {
      const [row] = await db
        .select({ total: spentTotal, count: spentCount })
        .from(transactions)
        .where(spentWhere(groupId, filter));
      return { total: Number(row.total), count: Number(row.count) };
    },

    /** The same spending per category, payer or day in one query: days newest first, the others largest first. */
    async spentInGroupBy(groupId: string, by: GroupSpentKey, filter: GroupSpentFilter = {}): Promise<GroupSpentPart[]> {
      const key = {
        category: sql<string>`${transactions.category_id}`,
        payer: sql<string>`${transactions.paid_by_member_id}`,
        day: sql<string>`strftime('%Y-%m-%d', ${transactions.occurred_at}, '+7 hours')`,
      }[by];
      const rows = await db
        .select({ key, total: spentTotal, count: spentCount })
        .from(transactions)
        .where(spentWhere(groupId, filter))
        .groupBy(key)
        .orderBy(desc(by === "day" ? key : spentTotal), key);
      return rows.map((r) => ({ key: r.key, total: Number(r.total), count: Number(r.count) }));
    },

    /** The first expenses of the same spending, largest or newest first. */
    async listSpentInGroup(
      groupId: string,
      { order, limit, ...filter }: GroupSpentFilter & { order: "largest" | "newest"; limit: number },
    ) {
      return db
        .select({
          id: transactions.id,
          note: transactions.note,
          amount: transactions.amount,
          category_id: transactions.category_id,
          occurred_at: transactions.occurred_at,
        })
        .from(transactions)
        .where(spentWhere(groupId, filter))
        .orderBy(
          ...(order === "largest" ? [desc(transactions.amount)] : []),
          desc(transactions.occurred_at),
          desc(transactions.created_at),
          desc(transactions.id),
        )
        .limit(limit);
    },

    /**
     * Live expenses of a group, newest first, with the number of live shares. All of them without `page`.
     * `filter.payerMemberId` keeps one payer; `filter.search` matches the shown title (note, or the category name
     * when the note is empty) case-insensitively, folded the same way as Lịch sử.
     */
    async listGroupExpenses(
      groupId: string,
      page?: { offset: number; limit: number },
      filter: GroupExpenseFilter = {},
    ): Promise<GroupExpenseListRow[]> {
      const conds = [eq(transactions.group_id, groupId), liveTxn, eq(transactions.type, "expense")];
      if (filter.payerMemberId) conds.push(eq(transactions.paid_by_member_id, filter.payerMemberId));
      const q = filter.search?.trim().toLocaleLowerCase("vi");
      if (q) {
        const base = and(...conds);
        const [notes, cats] = await Promise.all([
          db.selectDistinct({ note: transactions.note }).from(transactions).where(base),
          db.select({ id: category.id, name: category.name }).from(category),
        ]);
        const matchingNotes = notes.map((r) => r.note).filter((n) => n && n.toLocaleLowerCase("vi").includes(q));
        const matchingCats = cats.filter((c) => c.name.toLocaleLowerCase("vi").includes(q)).map((c) => c.id);
        if (matchingNotes.length === 0 && matchingCats.length === 0) return [];
        conds.push(
          sql`(${transactions.note} in (select value from json_each(${JSON.stringify(matchingNotes)})) or (${transactions.note} = '' and ${transactions.category_id} in (select value from json_each(${JSON.stringify(matchingCats)}))))`,
        );
      }
      const query = db
        .select({
          txn: transactions,
          share_count: sql<number>`(select count(*) from expense_shares es where es.transaction_id = transactions.id and es.deleted_at is null)`,
        })
        .from(transactions)
        .where(and(...conds))
        .orderBy(desc(transactions.occurred_at), desc(sql`transactions.rowid`));
      const rows = page ? await query.limit(page.limit).offset(page.offset) : await query;
      return rows.map((r) => ({ ...r.txn, share_count: Number(r.share_count) }));
    },

    /**
     * Live expenses of one group with only the fields the trip recap needs, oldest first.
     * Served by the `transactions_group_id_deleted_at_idx` index.
     */
    async listRecapExpenses(groupId: string): Promise<RecapExpense[]> {
      return db
        .select({
          id: transactions.id,
          amount: transactions.amount,
          occurred_at: transactions.occurred_at,
          category_id: transactions.category_id,
          paid_by_member_id: transactions.paid_by_member_id,
          note: transactions.note,
        })
        .from(transactions)
        .where(and(eq(transactions.group_id, groupId), liveTxn, eq(transactions.type, "expense")))
        .orderBy(asc(transactions.occurred_at), asc(transactions.id));
    },

    /** My (is_me) share of live group expenses in a VN local month `YYYY-MM`, integer VND. */
    async myShareByMonth(month: string): Promise<number> {
      return (await mySharesInMonth(month)).reduce((s, x) => s + x.amount, 0);
    },

    mySharesInMonth,
    mySharesInRange,
    myCategoryTotalsInMonth,

    getMonthDetail,

    /** My share per Vietnam-local day of a month (`month` is 1-12). Days with nothing are omitted. */
    async getDayTotals(year: number, month: number): Promise<Record<number, number>> {
      return (await getMonthDetail(year, month)).dayTotals;
    },

    /** My share per Vietnam-local month of a year, keyed 1-12. Months with nothing are omitted. */
    async getYearMonthTotals(year: number): Promise<Record<number, number>> {
      const from = monthBounds(monthKeyFor(year, 1)).from;
      const to = monthBounds(monthKeyFor(year, 12)).to;
      const { totals } = await convertBuckets(
        await myBuckets(from, to, sql`strftime('%m', ${transactions.occurred_at}, '+7 hours')`),
      );
      const out: Record<number, number> = {};
      for (const [m, total] of totals) if (total > 0) out[Number(m)] = total;
      return out;
    },

    /**
     * My converted share per Vietnam-local month `YYYY-MM` in [from, to) (each group's month bucket is converted once),
     * for the 6-month trend. Months with nothing are omitted.
     */
    async myMonthTotalsInRange(from: string, to: string): Promise<Record<string, number>> {
      const { totals } = await convertBuckets(await myBuckets(from, to, VN_MONTH));
      return Object.fromEntries(totals);
    },

    myUnconvertedInRange,

    async myUnconvertedInMonth(month: string): Promise<Unconverted[]> {
      const { from, to } = monthBounds(month);
      return myUnconvertedInRange(from, to);
    },

    /**
     * My total this month, the previous month, "Còn được nhận" and the month-over-month change. The change and the
     * alert use converted amounts only; groups without a rate are listed in `unconverted` (this month).
     * "Còn được nhận" is the same for every month, so a caller that already knows it can pass it in.
     */
    async getMonthSummary(
      year: number,
      month: number,
      loadReceivable: () => Promise<number> = createSettlementRepository(db).totalReceivable,
      loadUnconvertedBalances: () => Promise<Unconverted[]> = createSettlementRepository(db).unconvertedBalances,
    ): Promise<HomeMonthSummary> {
      const key = monthKeyFor(year, month);
      const [cur, prev, receivable, balances] = await Promise.all([
        myShareSum(key),
        myShareSum(previousMonthKey(key)),
        loadReceivable(),
        loadUnconvertedBalances(),
      ]);
      return buildMonthSummary(
        cur.total,
        prev.total,
        receivable,
        cur.unconverted,
        balances.filter((b) => b.amount < 0).map((b) => ({ ...b, amount: -b.amount })),
      );
    },

    /** Group expenses of a Vietnam-local day `YYYY-MM-DD` with my share, newest first. */
    async getExpensesForDay(date: string) {
      return createTransactionRepository(db).listWithReceiptFlag({ groupOnly: true, ...dayBounds(date) });
    },
  };
}

export type GroupExpenseRepository = ReturnType<typeof createGroupExpenseRepository>;
