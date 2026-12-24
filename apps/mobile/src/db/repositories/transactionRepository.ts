import { and, desc, eq, gte, isNotNull, isNull, lt, lte, or, sql, type SQL } from "drizzle-orm";

import { TransactionError } from "../../lib/transaction/types";
import { nowUtc } from "../columns";
import { newId } from "../ids";
import type { LastUsed } from "../../lib/target/types";
import { category, groupMembers, groups, TRANSACTION_SOURCES, transactions } from "../schema";
import type { AnyDb } from "../seed";

export type TransactionRow = typeof transactions.$inferSelect;

export type TransactionType = TransactionRow["type"];
export type TransactionSource = TransactionRow["source"];

export type NewTransaction = {
  type: TransactionType;
  /** Integer VND, > 0. */
  amount: number;
  category_id: string;
  note?: string;
  /** Any parseable date; stored as ISO UTC. */
  occurred_at: string;
  money_source?: string;
  photo_uri?: string | null;
  /** Receipt image (biên lai) attached to the transaction. */
  attachment_uri?: string | null;
  source?: TransactionSource;
  qr_data?: string | null;
};
export type TransactionPatch = Partial<NewTransaction>;

export type TransactionFilter = {
  /** Inclusive ISO UTC lower bound. */
  from?: string;
  /** Exclusive ISO UTC upper bound. Callers pass UTC instants of local month starts. */
  to?: string;
  categoryId?: string;
  type?: TransactionType;
  moneySource?: string;
  /** Case-insensitive (Vietnamese-aware) substring of the note. */
  search?: string;
  /** Only personal rows (`group_id IS NULL`), e.g. for the Tổng quan totals. */
  personalOnly?: boolean;
  /** Only live group expenses (`group_id IS NOT NULL AND type = 'expense'`). */
  groupOnly?: boolean;
  /** Only expenses of this group. */
  groupId?: string;
  /** Max rows returned (applied in SQL unless `search` is set). */
  limit?: number;
};

const TYPES = ["expense", "income"];
const SOURCES: readonly string[] = TRANSACTION_SOURCES;

const live = isNull(transactions.deleted_at);

export type HistoryCursor = { occurred_at: string; created_at: string; id: string };
export type HistoryRowData = TransactionRow & {
  hasReceipt: boolean;
  my_share: number;
  payerName: string | null;
  payerIsMe: boolean;
  groupName: string;
};
export type HistoryPage = { rows: HistoryRowData[]; cursor: HistoryCursor | null };

const SCAN_CHUNK = 200;

/** Newest `created_at` of a group's live rows, read from `transactions_group_id_deleted_at_idx` alone. */
const newestInGroup = sql<
  string | null
>`(select max(t.created_at) from transactions t where t.group_id = groups.id and t.deleted_at is null)`;

export type TransactionWithReceiptFlag = TransactionRow & { hasReceipt: boolean; my_share: number };

/** A transaction "has a receipt" when it has its own attachment or a live hand-off with a receipt. */
export function hasReceipt(
  row: Pick<TransactionRow, "attachment_uri">,
  handOffReceipt: string | null | undefined,
): boolean {
  return row.attachment_uri != null || handOffReceipt != null;
}

function listConditions(filter: TransactionFilter) {
  const conds: SQL[] = [live];
  if (filter.from !== undefined) conds.push(gte(transactions.occurred_at, filter.from));
  if (filter.to !== undefined) conds.push(lt(transactions.occurred_at, filter.to));
  if (filter.categoryId !== undefined) conds.push(eq(transactions.category_id, filter.categoryId));
  if (filter.type !== undefined) conds.push(eq(transactions.type, filter.type));
  if (filter.moneySource !== undefined) conds.push(eq(transactions.money_source, filter.moneySource));
  if (filter.personalOnly) conds.push(isNull(transactions.group_id));
  if (filter.groupId !== undefined) conds.push(eq(transactions.group_id, filter.groupId));
  if (filter.groupOnly) conds.push(isNotNull(transactions.group_id), eq(transactions.type, "expense"));
  return conds;
}

function matchesSearch(note: string, q: string | undefined): boolean {
  return !q || note.toLocaleLowerCase("vi").includes(q);
}

function checkAmount(amount: unknown): number {
  if (typeof amount !== "number" || !Number.isSafeInteger(amount) || amount <= 0) {
    throw new TransactionError("invalid_amount");
  }
  return amount;
}

function checkType(type: unknown): TransactionType {
  if (typeof type !== "string" || !TYPES.includes(type)) throw new TransactionError("invalid_type");
  return type as TransactionType;
}

function checkSource(source: unknown): TransactionSource {
  if (typeof source !== "string" || !SOURCES.includes(source)) throw new TransactionError("invalid_source");
  return source as TransactionSource;
}

function checkOccurredAt(value: unknown): string {
  const ms = typeof value === "string" || typeof value === "number" ? new Date(value).getTime() : NaN;
  if (Number.isNaN(ms)) throw new TransactionError("invalid_occurred_at");
  return new Date(ms).toISOString();
}

export function createTransactionRepository(db: AnyDb) {
  async function getById(id: string): Promise<TransactionRow | null> {
    const rows = await db
      .select()
      .from(transactions)
      .where(and(eq(transactions.id, id), live));
    return rows[0] ?? null;
  }

  async function requireLive(id: string): Promise<TransactionRow> {
    const row = await getById(id);
    if (!row) throw new TransactionError("not_found");
    return row;
  }

  async function checkCategory(id: unknown): Promise<string> {
    if (typeof id !== "string" || id.trim() === "") throw new TransactionError("category_required");
    const rows = await db
      .select({ id: category.id })
      .from(category)
      .where(and(eq(category.id, id), isNull(category.deleted_at)));
    if (rows.length === 0) throw new TransactionError("category_required");
    return id;
  }

  /**
   * Condition for a search on the note, or null when nothing matches. SQLite can't fold Vietnamese, so the distinct
   * notes are matched in JS; the rows themselves are then filtered and paged in SQL.
   */
  async function noteCondition(conds: SQL[], search: string): Promise<SQL | null> {
    const notes = await db
      .selectDistinct({ note: transactions.note })
      .from(transactions)
      .where(and(...conds));
    const matching = notes.map((r) => r.note).filter((note) => matchesSearch(note, search));
    if (matching.length === 0) return null;
    return sql`${transactions.note} in (select value from json_each(${JSON.stringify(matching)}))`;
  }

  return {
    getById,

    async create(input: NewTransaction): Promise<TransactionRow> {
      const type = checkType(input.type);
      const amount = checkAmount(input.amount);
      const category_id = await checkCategory(input.category_id);
      const occurred_at = checkOccurredAt(input.occurred_at);
      const source = checkSource(input.source ?? "manual");
      const now = nowUtc();
      const id = newId();
      await db.insert(transactions).values({
        id,
        created_at: now,
        updated_at: now,
        type,
        amount,
        currency: "VND",
        category_id,
        note: (input.note ?? "").trim(),
        occurred_at,
        money_source: input.money_source?.trim() || "Tiền mặt",
        photo_uri: input.photo_uri ?? null,
        attachment_uri: input.attachment_uri ?? null,
        source,
        qr_data: input.qr_data ?? null,
      });
      return requireLive(id);
    },

    async update(id: string, patch: TransactionPatch): Promise<TransactionRow> {
      await requireLive(id);
      const set: Partial<TransactionRow> = { updated_at: nowUtc() };
      if (patch.type !== undefined) set.type = checkType(patch.type);
      if (patch.amount !== undefined) set.amount = checkAmount(patch.amount);
      if (patch.category_id !== undefined) set.category_id = await checkCategory(patch.category_id);
      if (patch.occurred_at !== undefined) set.occurred_at = checkOccurredAt(patch.occurred_at);
      if (patch.source !== undefined) set.source = checkSource(patch.source);
      if (patch.note !== undefined) set.note = patch.note.trim();
      if (patch.money_source !== undefined) set.money_source = patch.money_source.trim() || "Tiền mặt";
      if (patch.photo_uri !== undefined) set.photo_uri = patch.photo_uri;
      if (patch.attachment_uri !== undefined) set.attachment_uri = patch.attachment_uri;
      if (patch.qr_data !== undefined) set.qr_data = patch.qr_data;
      await db.update(transactions).set(set).where(eq(transactions.id, id));
      return requireLive(id);
    },

    async softDelete(id: string): Promise<void> {
      await requireLive(id);
      const now = nowUtc();
      await db.update(transactions).set({ deleted_at: now, updated_at: now }).where(eq(transactions.id, id));
    },

    /** Clears `deleted_at` only; every other field stays as it was. */
    async restore(id: string): Promise<TransactionRow> {
      const rows = await db.select().from(transactions).where(eq(transactions.id, id));
      if (rows.length === 0 || rows[0].deleted_at === null) throw new TransactionError("not_found");
      await db.update(transactions).set({ deleted_at: null, updated_at: nowUtc() }).where(eq(transactions.id, id));
      return requireLive(id);
    },

    /** group id → newest `created_at` (when recorded, not the editable `occurred_at`) of its live transactions. */
    async lastRecordedAtByGroup(): Promise<Map<string, string>> {
      const rows = await db
        .select({ group_id: groups.id, last: newestInGroup })
        .from(groups)
        .where(isNull(groups.deleted_at));
      const map = new Map<string, string>();
      for (const r of rows) if (r.last) map.set(r.group_id, r.last);
      return map;
    },

    /** Where the newest live transaction went (rows of soft-deleted groups are ignored). Null on an empty DB. */
    async lastUsedTarget(): Promise<LastUsed> {
      // One index seek per live group (and one for personal rows) instead of sorting every transaction (#581).
      const newest = (where: SQL) =>
        sql`(select x.rowid from transactions x where ${where} and x.deleted_at is null order by x.created_at desc, x.rowid desc limit 1)`;
      const rows = (await (db as any).all(sql`
        select t.group_id, t.created_at as at
        from (
          select ${newest(sql`x.group_id = g.id`)} as id from groups g where g.deleted_at is null
          union all
          select ${newest(sql`x.group_id is null`)}
        ) newest
        cross join transactions t on t.rowid = newest.id
        order by t.created_at desc, t.rowid desc
        limit 1
      `)) as { group_id: string | null; at: string }[];
      if (rows.length === 0) return null;
      const { group_id, at } = rows[0];
      return { target: group_id === null ? "personal" : { groupId: group_id }, at };
    },

    async list(filter: TransactionFilter = {}): Promise<TransactionRow[]> {
      const q = filter.search?.trim().toLocaleLowerCase("vi");
      const query = db
        .select()
        .from(transactions)
        .where(and(...listConditions(filter)))
        .orderBy(desc(transactions.occurred_at), desc(transactions.created_at), desc(transactions.id));
      // SQLite LIKE/lower() don't case-fold Vietnamese diacritics, so match in JS (no SQL limit then).
      const rows = filter.limit !== undefined && !q ? await query.limit(filter.limit) : await query;
      const matched = rows.filter((r) => matchesSearch(r.note, q));
      return filter.limit !== undefined ? matched.slice(0, filter.limit) : matched;
    },

    /** Same rows and order as `list`, plus `hasReceipt` (own attachment or a live hand-off receipt). */
    async listWithReceiptFlag(filter: TransactionFilter = {}): Promise<TransactionWithReceiptFlag[]> {
      const handOffReceipt = sql<number>`exists (select 1 from hand_offs h where h.transaction_id = transactions.id and h.receipt_uri is not null and h.deleted_at is null)`;
      const myShare = sql<number>`coalesce((select sum(s.amount) from expense_shares s inner join group_members m on m.id = s.member_id where s.transaction_id = transactions.id and s.deleted_at is null and m.is_me = 1), 0)`;
      const rows = await db
        .select({ t: transactions, handOffReceipt, myShare })
        .from(transactions)
        .where(and(...listConditions(filter)))
        .orderBy(desc(transactions.occurred_at), desc(transactions.created_at), desc(transactions.id));
      const q = filter.search?.trim().toLocaleLowerCase("vi");
      return rows
        .filter((r) => matchesSearch(r.t.note, q))
        .map((r) => ({
          ...r.t,
          hasReceipt: hasReceipt(r.t, r.handOffReceipt ? "x" : null),
          my_share: Number(r.myShare),
        }));
    },
    /**
     * One page of group expenses for Lịch sử (keyset paging, newest first). Rows of deleted groups are hidden.
     * The page is extended to the end of the last day it touches, so a day total is never split across pages.
     */
    async listHistoryPage(
      filter: TransactionFilter = {},
      cursor: HistoryCursor | null = null,
      pageSize = 30,
    ): Promise<HistoryPage> {
      const handOffReceipt = sql<number>`exists (select 1 from hand_offs h where h.transaction_id = transactions.id and h.receipt_uri is not null and h.deleted_at is null)`;
      const myShare = sql<number>`coalesce((select sum(s.amount) from expense_shares s inner join group_members m on m.id = s.member_id where s.transaction_id = transactions.id and s.deleted_at is null and m.is_me = 1), 0)`;
      const q = filter.search?.trim().toLocaleLowerCase("vi");
      const dayOf = (iso: string) => new Date(Date.parse(iso) + 7 * 3_600_000).toISOString().slice(0, 10);
      const filters = listConditions({ ...filter, groupOnly: true });
      if (q) {
        const noteMatches = await noteCondition(filters, q);
        if (!noteMatches) return { rows: [], cursor: null };
        filters.push(noteMatches);
      }
      const out: HistoryRowData[] = [];
      let pos = cursor;
      let exhausted = false;
      let lastDay: string | null = null;
      while (!exhausted) {
        const conds = [...filters, isNull(groups.deleted_at)];
        if (pos) {
          // The index can start at this bound; the row-by-row comparison below can't use it.
          conds.push(lte(transactions.occurred_at, pos.occurred_at));
          conds.push(
            or(
              lt(transactions.occurred_at, pos.occurred_at),
              and(eq(transactions.occurred_at, pos.occurred_at), lt(transactions.created_at, pos.created_at)),
              and(
                eq(transactions.occurred_at, pos.occurred_at),
                eq(transactions.created_at, pos.created_at),
                lt(transactions.id, pos.id),
              ),
            )!,
          );
        }
        const rows = await db
          .select({
            t: transactions,
            handOffReceipt,
            myShare,
            payerName: groupMembers.name,
            payerIsMe: groupMembers.is_me,
            groupName: groups.name,
          })
          .from(transactions)
          .innerJoin(groups, eq(groups.id, transactions.group_id))
          .leftJoin(groupMembers, eq(groupMembers.id, transactions.paid_by_member_id))
          .where(and(...conds))
          .orderBy(desc(transactions.occurred_at), desc(transactions.created_at), desc(transactions.id))
          .limit(SCAN_CHUNK);
        if (rows.length < SCAN_CHUNK) exhausted = true;
        let stopped = false;
        for (const r of rows) {
          const day = dayOf(r.t.occurred_at);
          if (out.length >= pageSize && day !== lastDay) {
            stopped = true;
            break;
          }
          pos = { occurred_at: r.t.occurred_at, created_at: r.t.created_at, id: r.t.id };
          out.push({
            ...r.t,
            hasReceipt: hasReceipt(r.t, r.handOffReceipt ? "x" : null),
            my_share: Number(r.myShare),
            payerName: r.payerName ?? null,
            payerIsMe: !!r.payerIsMe,
            groupName: r.groupName,
          });
          lastDay = day;
        }
        if (stopped) return { rows: out, cursor: pos };
      }
      return { rows: out, cursor: null };
    },
  };
}

export type TransactionRepository = ReturnType<typeof createTransactionRepository>;
