import {
  createBankAccountRepository,
  createCategoryRepository,
  createGroupExpenseRepository,
  createGroupRepository,
  createMoneySourceRepository,
  createTransactionRepository,
} from "@/db/repositories";
import type { AnyDb } from "@/db/seed";
import { openTestDb } from "@/db/testing/testDb";
import { toTransactionFilter, defaultFilters } from "@/lib/history/filter";
import { groupByDay } from "@/lib/history/groupByDay";
import { catId } from "@/testing/repoTestUtils";

import { loadOverview } from "../loadOverview";
import { loadCategoryBreakdown, loadMonthlyTrend } from "../loadStats";

const NOW = new Date("2026-11-22T05:00:00Z");
const food = catId("Ăn uống", "expense");
const move = catId("Di chuyển", "expense");

async function setup() {
  const { db } = openTestDb();
  const a = db as unknown as AnyDb;
  const transactions = createTransactionRepository(a);
  const groupExpenses = createGroupExpenseRepository(a);
  const categories = createCategoryRepository(a);
  const groups = createGroupRepository(a);
  const repos = { transactions, groupExpenses, categories };
  const g = await groups.createGroup({ name: "Đà Lạt", members: ["An", "Bình", "Chi"] });
  const ids = g.members.map((m) => m.id);
  const group = (amount: number, occurredAt: string, categoryId: string, payer = 0, memberIds = ids) =>
    groupExpenses.createGroupExpense({
      groupId: g.id,
      amount,
      payerMemberId: ids[payer],
      splitMode: "equal",
      shares: memberIds.map((memberId) => ({ memberId })),
      occurredAt,
      categoryId,
    });
  const personal = (amount: number, occurred_at: string, type: "expense" | "income" = "expense") =>
    transactions.create({
      type,
      amount,
      occurred_at,
      note: "",
      category_id: type === "expense" ? food : catId("Lương", "income"),
    });
  return { a, repos, group, personal, g, ids };
}

describe("group-only totals (#524)", () => {
  it("AC1: personal expenses, income and money sources are ignored everywhere", async () => {
    const s = await setup();
    await s.personal(100_000, "2026-11-10T03:00:00Z");
    await s.personal(200_000, "2026-11-11T03:00:00Z");
    await s.personal(300_000, "2026-11-12T03:00:00Z");
    await s.personal(5_000_000, "2026-11-13T03:00:00Z", "income");
    const sources = createMoneySourceRepository(s.a);
    await sources.addSource("Visa", "card");
    await sources.addSource("Momo", "wallet");
    const lunch = await s.group(1_000_000, "2026-11-20T03:00:00Z", food); // 4 members → 250.000
    const taxi = await s.group(90_000, "2026-11-21T03:00:00Z", move, 1, s.ids.slice(0, 3)); // 3 → 30.000

    const { overview, recent, hasAny, categoryNames } = await loadOverview(s.repos, { now: NOW });
    expect(overview.expenseTotal).toBe(280_000);
    expect(overview.incomeTotal).toBe(0);
    expect(hasAny).toBe(true);
    expect(recent.map((r) => r.id).sort()).toEqual([lunch.id, taxi.id].sort());
    expect(overview.top.map((t) => [t.category, t.amount])).toEqual([
      [categoryNames[food], 250_000],
      [categoryNames[move], 30_000],
    ]);

    const breakdown = await loadCategoryBreakdown(s.repos, "2026-11", "expense");
    expect(breakdown.total).toBe(280_000);
    expect(breakdown.items.map((i) => i.amount)).toEqual([250_000, 30_000]);

    const rows = await s.repos.transactions.listWithReceiptFlag(toTransactionFilter(defaultFilters(NOW)));
    expect(rows.map((r) => r.id).sort()).toEqual([lunch.id, taxi.id].sort());
    const days = groupByDay(rows, NOW);
    expect(days.map((d) => [d.dayKey, d.expenseTotal, d.incomeTotal])).toEqual([
      ["2026-11-21", 30_000, 0],
      ["2026-11-20", 250_000, 0],
    ]);
  });

  it("AC1: the history filter lists only group rows, never a hidden income row", async () => {
    const s = await setup();
    await s.personal(5_000_000, "2026-11-13T03:00:00Z", "income");
    await s.group(1_000_000, "2026-11-20T03:00:00Z", food);
    const rows = await s.repos.transactions.listWithReceiptFlag(toTransactionFilter(defaultFilters(NOW)));
    expect(rows.map((r) => r.type)).toEqual(["expense"]);
  });

  it("AC2: I pay 1.000.000 in a group of 4 and every total reads 250.000", async () => {
    const s = await setup();
    await s.group(1_000_000, "2026-11-20T03:00:00Z", food, 0);
    const { overview } = await loadOverview(s.repos, { now: NOW });
    expect(overview.expenseTotal).toBe(250_000);
    const rows = await s.repos.transactions.listWithReceiptFlag(toTransactionFilter(defaultFilters(NOW)));
    expect(rows[0].my_share).toBe(250_000);
    expect(groupByDay(rows, NOW)[0].expenseTotal).toBe(250_000);
    const breakdown = await loadCategoryBreakdown(s.repos, "2026-11", "expense");
    expect(breakdown.total).toBe(250_000);
    expect(breakdown.items[0].amount).toBe(250_000);
    const trend = await loadMonthlyTrend(s.repos, "2026-11");
    expect(trend[trend.length - 1].total).toBe(250_000);
  });

  it("an expense in a soft-deleted group is not counted", async () => {
    const s = await setup();
    await s.group(1_000_000, "2026-11-20T03:00:00Z", food);
    await createGroupRepository(s.a).deleteGroup(s.g.id);
    expect((await loadOverview(s.repos, { now: NOW })).overview.expenseTotal).toBe(0);
    expect((await loadMonthlyTrend(s.repos, "2026-11")).every((p) => p.total === 0)).toBe(true);
  });

  it("bank accounts are untouched by the totals", async () => {
    const s = await setup();
    await createBankAccountRepository(s.a).addAccount({
      bank_bin: "970423",
      account_no: "0123456789",
      account_name: "HOANG LE",
    });
    expect((await loadOverview(s.repos, { now: NOW })).hasAny).toBe(false);
  });
});
