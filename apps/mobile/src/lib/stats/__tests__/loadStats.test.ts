import {
  createCategoryRepository,
  createGroupExpenseRepository,
  createGroupRepository,
  createProfileRepository,
  createTransactionRepository,
} from "@/db/repositories";
import type { Repositories } from "@/db/RepositoriesProvider";
import type { AnyDb } from "@/db/seed";
import { openTestDb } from "@/db/testing/testDb";
import { catId } from "@/testing/repoTestUtils";

import { loadCategoryBreakdown, loadMonthlyTrend } from "../loadStats";

const food = catId("Ăn uống", "expense");

async function setup() {
  const { db } = openTestDb();
  const d = db as unknown as AnyDb;
  const transactions = createTransactionRepository(d);
  const groupExpenses = createGroupExpenseRepository(d);
  const categories = createCategoryRepository(d);
  await createProfileRepository(d).setDisplayName("Hoàng");
  const g = await createGroupRepository(d).createGroup({ name: "Đà Lạt", members: ["An", "Bình", "Chi"] });
  const ids = g.members.map((m) => m.id);
  const repos = { transactions, groupExpenses, categories } as unknown as Pick<
    Repositories,
    "transactions" | "categories" | "groupExpenses"
  >;
  const add = (amount: number, occurred_at: string, type: "expense" | "income" = "expense") =>
    transactions.create({
      type,
      amount,
      occurred_at,
      note: "",
      category_id: type === "expense" ? food : catId("Lương", "income"),
    });
  const group = (amount: number, occurredAt: string) =>
    groupExpenses.createGroupExpense({
      groupId: g.id,
      amount,
      payerMemberId: ids[0],
      splitMode: "equal",
      shares: ids.concat().map((memberId) => ({ memberId })),
      occurredAt,
      categoryId: food,
    });
  return { repos, add, group, transactions, groupExpenses };
}

describe("loadStats", () => {
  it("breakdown holds only my equal share of group expenses; personal rows are ignored", async () => {
    const s = await setup();
    await s.add(300_000, "2026-11-05T03:00:00Z");
    await s.group(1_000_000, "2026-11-20T08:00:00Z");
    const r = await loadCategoryBreakdown(s.repos, "2026-11", "expense");
    expect(r.total).toBe(250_000);
    expect(r.groupShareTotal).toBe(250_000);
    expect(r.items).toEqual([{ categoryId: food, category: "Ăn uống", amount: 250_000 }]);
  });

  it("soft-deleted rows and other months are excluded", async () => {
    const s = await setup();
    const ge = await s.group(1_000_000, "2026-11-20T08:00:00Z");
    await s.transactions.softDelete(ge.id);
    await s.group(280_000, "2026-10-05T03:00:00Z");
    expect((await loadCategoryBreakdown(s.repos, "2026-11", "expense")).total).toBe(0);
    expect((await loadCategoryBreakdown(s.repos, "2026-10", "expense")).total).toBe(70_000);
  });

  it("income breakdown is empty", async () => {
    const s = await setup();
    await s.add(25_000_000, "2026-11-01T03:00:00Z", "income");
    await s.group(1_000_000, "2026-11-20T08:00:00Z");
    const r = await loadCategoryBreakdown(s.repos, "2026-11", "income");
    expect(r.total).toBe(0);
    expect(r.items).toEqual([]);
  });

  it("trend uses my group share per month and ignores personal rows", async () => {
    const s = await setup();
    await s.add(100_000, "2026-06-05T03:00:00Z");
    await s.group(1_000_000, "2026-10-20T08:00:00Z");
    await s.group(160_000, "2026-11-05T03:00:00Z");
    await s.group(999_000, "2026-05-31T03:00:00Z"); // out of window
    const r = await loadMonthlyTrend(s.repos, "2026-11");
    expect(r.map((p) => p.total)).toEqual([0, 0, 0, 0, 250_000, 40_000]);
  });

  it("empty DB", async () => {
    const s = await setup();
    expect(await loadCategoryBreakdown(s.repos, "2026-11", "expense")).toEqual({
      total: 0,
      groupShareTotal: 0,
      items: [],
      unconverted: [],
    });
    expect((await loadMonthlyTrend(s.repos, "2026-11")).every((p) => p.total === 0)).toBe(true);
  });
});
