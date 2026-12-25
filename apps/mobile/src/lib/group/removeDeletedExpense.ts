import type { GroupExpenseListRow } from "@/db/repositories";

type Totals = {
  total: number;
  count: number;
  expenses: GroupExpenseListRow[];
  paidBy: Map<string, number>;
};

/**
 * Removes a deleted expense from the group screen state, once. When the row is no longer in the list, a reload
 * from SQL already ran and its numbers are right, so the state comes back unchanged (never subtracts twice).
 */
export function removeDeletedExpense<T extends Totals>(d: T, row: { id: string; amount: number }): T {
  const gone = d.expenses.find((e) => e.id === row.id);
  if (!gone) return d;
  const paidBy = new Map(d.paidBy);
  if (gone.paid_by_member_id)
    paidBy.set(gone.paid_by_member_id, (paidBy.get(gone.paid_by_member_id) ?? 0) - gone.amount);
  return {
    ...d,
    expenses: d.expenses.filter((e) => e.id !== row.id),
    total: d.total - gone.amount,
    count: d.count - 1,
    paidBy,
  };
}
