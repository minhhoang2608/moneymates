import {
  createCategoryRepository,
  createGroupExpenseRepository,
  createGroupRepository,
  createTransactionRepository,
} from "@/db/repositories";
import type { AnyDb } from "@/db/seed";
import { buildPerfDataset } from "@/db/perf/perfDataset";
import { seedPerfData } from "@/db/perf/seedPerfData";
import { openTestDb } from "@/db/testing/testDb";
import { catId } from "@/testing/repoTestUtils";

import { loadOverview } from "../loadOverview";

const NOW = new Date("2026-11-22T05:00:00Z");

async function setup() {
  const { db } = openTestDb();
  const a = db as unknown as AnyDb;
  const transactions = createTransactionRepository(a);
  const categories = createCategoryRepository(a);
  const groupExpenses = createGroupExpenseRepository(a);
  const groups = createGroupRepository(a);
  const repos = { transactions, categories, groupExpenses };
  const g = await groups.createGroup({ name: "Đà Lạt", members: ["An", "Bình", "Chi"] });
  const ids = g.members.map((m) => m.id);
  /** Group expense of `amount` split equally between 4; I am the first member. */
  const add = (amount: number, occurredAt: string, payer = 0) =>
    groupExpenses.createGroupExpense({
      groupId: g.id,
      amount,
      payerMemberId: ids[payer],
      splitMode: "equal",
      shares: ids.map((memberId) => ({ memberId })),
      occurredAt,
    });
  const addPersonal = (amount: number, occurred_at: string, type: "expense" | "income" = "expense") =>
    transactions.create({
      type,
      amount,
      occurred_at,
      note: "",
      category_id: catId(type === "expense" ? "Ăn uống" : "Lương", type),
    });
  return { repos, add, addPersonal, transactions, groups, g };
}

describe("loadOverview", () => {
  it("totals are my share of group expenses; personal rows and income are ignored", async () => {
    const { repos, add, addPersonal } = await setup();
    await add(400_000, "2026-11-05T03:00:00Z");
    await add(200_000, "2026-11-06T03:00:00Z", 1);
    await addPersonal(999_000, "2026-11-05T03:00:00Z");
    await addPersonal(25_000_000, "2026-11-01T03:00:00Z", "income");
    const d = await loadOverview(repos, { now: NOW });
    expect(d.overview.expenseTotal).toBe(150_000);
    expect(d.overview.myShareTotal).toBe(150_000);
    expect(d.overview.incomeTotal).toBe(0);
    expect(d.recent).toHaveLength(2);
    expect(d.hasAny).toBe(true);
  });

  it("month boundaries: local 00:00 on the 1st belongs to the new month", async () => {
    const { repos, add } = await setup();
    await add(40_000, "2026-10-31T17:00:00Z"); // 01/11 00:00 VN
    await add(80_000, "2026-10-31T16:59:59Z"); // 31/10 23:59:59 VN
    const d = await loadOverview(repos, { now: NOW });
    expect(d.overview.expenseTotal).toBe(10_000);
    expect(d.overview.lastExpenseTotal).toBe(20_000);
  });

  it("deleting a group expense drops its share", async () => {
    const { repos, add, transactions } = await setup();
    const row = await add(1_000_000, "2026-11-10T03:00:00Z");
    expect((await loadOverview(repos, { now: NOW })).overview.expenseTotal).toBe(250_000);
    await transactions.softDelete(row.id);
    const after = await loadOverview(repos, { now: NOW });
    expect(after.overview.expenseTotal).toBe(0);
    expect(after.hasAny).toBe(false);
  });

  it("7 group expenses give the 5 most recent in order", async () => {
    const { repos, add } = await setup();
    for (let i = 1; i <= 7; i++) await add(i * 4000, `2026-11-0${i}T03:00:00Z`);
    const d = await loadOverview(repos, { now: NOW });
    expect(d.recent.map((r) => r.amount)).toEqual([28_000, 24_000, 20_000, 16_000, 12_000]);
  });

  it("expenses of a soft-deleted group are excluded", async () => {
    const { repos, add, groups, g } = await setup();
    await add(400_000, "2026-11-05T03:00:00Z");
    await groups.deleteGroup(g.id);
    const d = await loadOverview(repos, { now: NOW });
    expect(d.overview.expenseTotal).toBe(0);
  });

  it("#548: the SQL category totals give the same overview as adding up every share", async () => {
    const { db } = openTestDb();
    const a = db as unknown as AnyDb;
    await seedPerfData(a, buildPerfDataset());
    const groupExpenses = createGroupExpenseRepository(a);
    const repos = {
      transactions: createTransactionRepository(a),
      categories: createCategoryRepository(a),
      groupExpenses,
    };
    for (const now of ["2026-12-15T05:00:00Z", "2026-01-15T05:00:00Z", "2025-06-15T05:00:00Z"]) {
      const fromSql = await loadOverview(repos, { now: new Date(now) });
      const fromRows = await loadOverview(repos, { now: new Date(now), myShares: groupExpenses.mySharesInMonth });
      expect(fromSql.overview.expenseTotal).toBeGreaterThan(0);
      expect(fromSql).toEqual(fromRows);
    }
  });

  it("#898 AC3: a USD group without a rate stays out of the totals and the >20% alert", async () => {
    const { repos, add, groups } = await setup();
    await add(4_000_000, "2026-10-10T03:00:00Z"); // my share 1.000.000đ last month
    await add(5_200_000, "2026-11-10T03:00:00Z"); // my share 1.300.000đ this month
    const usd = await groups.createGroup({ name: "New York", currency: "USD", exchange_rate: null, members: ["An"] });
    const [me, an] = usd.members.map((m) => m.id);
    await repos.groupExpenses.createGroupExpense({
      groupId: usd.id,
      amount: 10_000,
      payerMemberId: me,
      splitMode: "equal",
      shares: [{ memberId: me }, { memberId: an }],
      occurredAt: "2026-11-12T03:00:00Z",
    });
    const d = await loadOverview(repos, { now: NOW });
    expect(d.overview.expenseTotal).toBe(1_300_000);
    expect(d.overview.lastExpenseTotal).toBe(1_000_000);
    expect(d.overview.alert).toBe("up");
    expect(d.unconverted).toEqual([expect.objectContaining({ currency: "USD", amount: 5000 })]);
  });
});
