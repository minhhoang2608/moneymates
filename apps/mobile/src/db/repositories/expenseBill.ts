import { and, asc, eq, isNull } from "drizzle-orm";

import { GroupError } from "../../lib/group/types";
import { newId } from "../ids";
import { expenseBillItems, transactions } from "../schema";
import type { AnyDb } from "../seed";

export type ExpenseBillItemInput = {
  name: string;
  /** Integer VND, ≥ 0. */
  amount: number;
  /** Who had it: at least one live member of the group. */
  memberIds: string[];
};

/** The item list behind a split by item. Items + fee + tax − discount must equal the expense amount. */
export type ExpenseBillInput = {
  items: ExpenseBillItemInput[];
  serviceFee?: number | null;
  tax?: number | null;
  /** Positive amount taken off the bill. */
  discount?: number | null;
};

export type ExpenseBill = {
  /** In saved order. */
  items: (ExpenseBillItemInput & { id: string })[];
  serviceFee: number;
  tax: number;
  discount: number;
};

const liveItem = isNull(expenseBillItems.deleted_at);
const bad = (reason: string, diff?: number) => new GroupError("invalid_split", { reason, diff });

function money(value: number | null | undefined): number {
  const n = value ?? 0;
  if (!Number.isSafeInteger(n) || n < 0) throw bad("invalid_bill_amount");
  return n;
}

/** Checks a bill against its expense and fills in the missing extras. Throws `GroupError("invalid_split")`. */
export function checkBill(
  bill: ExpenseBillInput,
  expense: { amount: number; splitMode: string; memberIds: string[] },
): Required<ExpenseBillInput> {
  if (expense.splitMode !== "amount") throw bad("bill_needs_amount_split");
  if (bill.items.length === 0) throw bad("no_items");
  const known = new Set(expense.memberIds);
  let sum = 0;
  const items = bill.items.map((it) => {
    if (it.memberIds.length === 0) throw bad("item_without_people");
    if (new Set(it.memberIds).size !== it.memberIds.length) throw bad("duplicate_member");
    if (it.memberIds.some((id) => !known.has(id))) throw new GroupError("invalid_share_member");
    const amount = money(it.amount);
    sum += amount;
    return { name: it.name.trim(), amount, memberIds: [...it.memberIds] };
  });
  const [serviceFee, tax, discount] = [money(bill.serviceFee), money(bill.tax), money(bill.discount)];
  const diff = sum + serviceFee + tax - discount - expense.amount;
  if (diff !== 0) throw bad("bill_total_mismatch", diff);
  return { items, serviceFee, tax, discount };
}

/** The bill columns of `transactions`; all null without a bill. */
export function billColumns(bill: Required<ExpenseBillInput> | null) {
  return {
    service_fee: bill ? bill.serviceFee : null,
    tax: bill ? bill.tax : null,
    discount: bill ? bill.discount : null,
  };
}

/** Inserts the items. Runs inside the caller's transaction. */
export function insertBillItems(tx: any, expenseId: string, bill: Required<ExpenseBillInput>, now: string): void {
  tx.insert(expenseBillItems)
    .values(
      bill.items.map((it, position) => ({
        id: newId(),
        created_at: now,
        updated_at: now,
        expense_id: expenseId,
        name: it.name,
        amount: it.amount,
        member_ids: it.memberIds,
        position,
      })),
    )
    .run();
}

/** Soft-deletes the live items. Runs inside the caller's transaction. */
export function deleteBillItems(tx: any, expenseId: string, now: string): void {
  tx.update(expenseBillItems)
    .set({ deleted_at: now, updated_at: now })
    .where(and(eq(expenseBillItems.expense_id, expenseId), liveItem))
    .run();
}

/** Brings back the items that were deleted together with the expense, not the ones an earlier edit replaced. */
export function restoreBillItems(tx: any, expenseId: string, deletedAt: string, now: string): void {
  tx.update(expenseBillItems)
    .set({ deleted_at: null, updated_at: now })
    .where(and(eq(expenseBillItems.expense_id, expenseId), eq(expenseBillItems.deleted_at, deletedAt)))
    .run();
}

/** The live item list of a live expense, or null when it was not split by item. */
export async function loadBill(db: AnyDb, expenseId: string): Promise<ExpenseBill | null> {
  const [rows, expense] = await Promise.all([
    db
      .select()
      .from(expenseBillItems)
      .where(and(eq(expenseBillItems.expense_id, expenseId), liveItem))
      .orderBy(asc(expenseBillItems.position)),
    db
      .select({ serviceFee: transactions.service_fee, tax: transactions.tax, discount: transactions.discount })
      .from(transactions)
      .where(and(eq(transactions.id, expenseId), isNull(transactions.deleted_at))),
  ]);
  if (rows.length === 0 || expense.length === 0) return null;
  return {
    items: rows.map((r) => ({ id: r.id, name: r.name, amount: Number(r.amount), memberIds: r.member_ids })),
    serviceFee: Number(expense[0].serviceFee ?? 0),
    tax: Number(expense[0].tax ?? 0),
    discount: Number(expense[0].discount ?? 0),
  };
}
