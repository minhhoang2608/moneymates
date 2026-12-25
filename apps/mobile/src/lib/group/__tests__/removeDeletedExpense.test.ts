import type { GroupExpenseListRow } from "@/db/repositories";
import { removeDeletedExpense } from "../removeDeletedExpense";

const e = (id: string, amount: number, payer: string) =>
  ({ id, amount, paid_by_member_id: payer }) as unknown as GroupExpenseListRow;

const state = () => ({
  total: 960000,
  count: 2,
  expenses: [e("a", 10000, "m1"), e("b", 950000, "m2")],
  paidBy: new Map([
    ["m1", 10000],
    ["m2", 950000],
  ]),
});

describe("removeDeletedExpense (#1022)", () => {
  it("subtracts the amount once from total, count and the payer", () => {
    const next = removeDeletedExpense(state(), { id: "a", amount: 10000 });
    expect(next.total).toBe(950000);
    expect(next.count).toBe(1);
    expect(next.paidBy.get("m1")).toBe(0);
    expect(next.expenses.map((x) => x.id)).toEqual(["b"]);
  });

  it("returns the same state when a reload already removed the row", () => {
    const reloaded = { ...state(), total: 950000, count: 1, expenses: [e("b", 950000, "m2")] };
    expect(removeDeletedExpense(reloaded, { id: "a", amount: 10000 })).toBe(reloaded);
  });

  it("is idempotent", () => {
    const once = removeDeletedExpense(state(), { id: "a", amount: 10000 });
    expect(removeDeletedExpense(once, { id: "a", amount: 10000 })).toBe(once);
  });

  it("works for a 2-decimal currency (USD cents)", () => {
    const d = {
      total: 153150,
      count: 2,
      expenses: [e("a", 150000, "m1"), e("b", 3150, "m1")],
      paidBy: new Map([["m1", 153150]]),
    };
    const next = removeDeletedExpense(d, { id: "a", amount: 150000 });
    expect(next.total).toBe(3150);
    expect(removeDeletedExpense(next, { id: "a", amount: 150000 }).total).toBe(3150);
  });
});
