import { buildGroupsPage } from "../../lib/group/groupsPage";
import { loadCategoryBreakdown, loadMonthlyTrendDetail } from "../../lib/stats/loadStats";
import { loadHomeMonth } from "../../lib/stats/loadHomeMonth";
import { loadOverview } from "../../lib/stats/loadOverview";
import {
  createCategoryRepository,
  createGroupExpenseRepository,
  createGroupRepository,
  createSettlementRepository,
  createTransactionRepository,
} from "../repositories";
import type { AnyDb } from "../seed";
import { openTestDb } from "../testing/testDb";

const RATE = 260_000_000; // 1 USD = 26.000đ

function setup() {
  const d = openTestDb().db as unknown as AnyDb;
  const repos = {
    groups: createGroupRepository(d),
    groupExpenses: createGroupExpenseRepository(d),
    settlements: createSettlementRepository(d),
    transactions: createTransactionRepository(d),
    categories: createCategoryRepository(d),
  };
  async function group(name: string, opts: { currency?: string; exchange_rate?: number | null } = {}) {
    const g = await repos.groups.createGroup({ name, members: ["An"], ...opts });
    const [me, an] = g.members.map((m) => m.id);
    return { id: g.id, me, an };
  }
  const spend = (g: { id: string; me: string; an: string }, amount: number, at: string, payer = g.me, who = [g.me]) =>
    repos.groupExpenses.createGroupExpense({
      groupId: g.id,
      amount,
      payerMemberId: payer,
      splitMode: "equal",
      shares: who.map((memberId) => ({ memberId })),
      occurredAt: at,
    });
  return { d, repos, group, spend };
}

describe("VND totals with an unconverted list (#886)", () => {
  it("AC1: a VND share and a USD share add up to the month and day totals", async () => {
    const { repos, group, spend } = setup();
    const vnd = await group("Đà Lạt");
    const usd = await group("Seoul", { currency: "USD", exchange_rate: RATE });
    await spend(vnd, 500_000, "2026-11-10T03:00:00Z");
    await spend(usd, 1000, "2026-11-10T04:00:00Z");
    await spend(usd, 1000, "2026-11-12T04:00:00Z");

    const summary = await repos.groupExpenses.getMonthSummary(2026, 11);
    expect(summary.total).toBe(500_000 + 2 * 260_000);
    expect(summary.unconverted).toEqual([]);
    expect(await repos.groupExpenses.myShareByMonth("2026-11")).toBe(summary.total);
    const home = await loadHomeMonth(repos, 2026, 11);
    expect(home.dayTotals).toEqual({ 10: 760_000, 12: 260_000 });
    expect(await repos.groupExpenses.getYearMonthTotals(2026)).toEqual({ 11: 1_020_000 });
  });

  it("AC2: a group without a rate is listed apart; setting the rate moves it into the totals", async () => {
    const { repos, group, spend } = setup();
    const vnd = await group("Đà Lạt");
    const usd = await group("Seoul", { currency: "USD" });
    await spend(vnd, 500_000, "2026-11-10T03:00:00Z");
    await spend(usd, 12_000, "2026-11-11T03:00:00Z");

    let home = await loadHomeMonth(repos, 2026, 11);
    expect(home.summary.total).toBe(500_000);
    expect(home.dayTotals).toEqual({ 10: 500_000 });
    expect(home.unconverted).toEqual([{ groupId: usd.id, currency: "USD", amount: 12_000 }]);
    expect(home.summary.unconverted).toEqual(home.unconverted);
    expect((await loadOverview(repos, { now: new Date("2026-11-15T05:00:00Z") })).unconverted).toEqual(
      home.unconverted,
    );

    await repos.groups.updateGroup(usd.id, { exchange_rate: RATE });
    home = await loadHomeMonth(repos, 2026, 11);
    expect(home.summary.total).toBe(500_000 + 3_120_000);
    expect(home.unconverted).toEqual([]);
  });

  it("AC3: the alert, the breakdown and the trend use converted amounts only", async () => {
    const { repos, group, spend } = setup();
    const vnd = await group("Đà Lạt");
    const usd = await group("Seoul", { currency: "USD" });
    await spend(vnd, 1_000_000, "2026-10-10T03:00:00Z");
    await spend(vnd, 1_300_000, "2026-11-10T03:00:00Z");
    await spend(usd, 5000, "2026-11-11T03:00:00Z");

    const s = await repos.groupExpenses.getMonthSummary(2026, 11);
    expect(s).toMatchObject({ total: 1_300_000, previousTotal: 1_000_000, changeBp: 3000, alert: "up" });
    expect(s.unconverted).toEqual([{ groupId: usd.id, currency: "USD", amount: 5000 }]);

    const breakdown = await loadCategoryBreakdown(repos, "2026-11", "expense");
    expect(breakdown.total).toBe(1_300_000);
    expect(breakdown.unconverted).toEqual(s.unconverted);
    const { points, unconverted } = await loadMonthlyTrendDetail(repos, "2026-11");
    expect(points.slice(-2).map((p) => p.total)).toEqual([1_000_000, 1_300_000]);
    expect(unconverted).toEqual(s.unconverted);
    const overview = await loadOverview(repos, { now: new Date("2026-11-15T05:00:00Z") });
    expect(overview.overview.expenseTotal).toBe(1_300_000);
  });

  it("AC4: Còn được nhận and Bạn cần trả add up VND debts of groups with a rate only", async () => {
    const { repos, group, spend } = setup();
    const vnd = await group("Đà Lạt");
    const usd = await group("Seoul", { currency: "USD", exchange_rate: RATE });
    const jpy = await group("Tokyo", { currency: "JPY" });
    await spend(vnd, 200_000, "2026-11-10T03:00:00Z", vnd.me, [vnd.me, vnd.an]); // An owes 100.000
    await spend(usd, 7100, "2026-11-10T03:00:00Z", usd.me, [usd.me, usd.an]); // An owes 35,50 USD
    await spend(jpy, 3000, "2026-11-10T03:00:00Z", jpy.an, [jpy.me, jpy.an]); // I owe 1.500 JPY

    let open = await repos.settlements.listOpenBalances();
    const byGroup = Object.fromEntries(open.map((b) => [b.groupId, b]));
    expect(byGroup[usd.id]).toMatchObject({
      balance: -923_000,
      originalBalance: -3550,
      currency: "USD",
      converted: true,
    });
    expect(byGroup[jpy.id]).toMatchObject({ balance: 0, originalBalance: 1500, converted: false });
    expect(await repos.settlements.totalReceivable()).toBe(1_023_000);

    await repos.settlements.markPaid(usd.id, usd.an, 500_000);
    open = await repos.settlements.listOpenBalances();
    expect(open.find((b) => b.groupId === usd.id)).toMatchObject({ balance: -423_000, originalBalance: -3550 });
    expect(await repos.settlements.totalReceivable()).toBe(523_000);

    const page = buildGroupsPage(await repos.groups.listGroups(), open, new Date("2026-11-20T00:00:00Z"));
    expect(page.receivable).toBe(523_000);
    expect(page.payable).toBe(0);
    const rows = Object.fromEntries([...page.active, ...page.ended].map((r) => [r.group.id, r]));
    expect(rows[usd.id].receivable).toBe(3550); // stays in USD cents
    expect(rows[jpy.id].payable).toBe(1500);
    expect(page.unconverted).toEqual([{ groupId: jpy.id, currency: "JPY", amount: -1500 }]);
    expect((await repos.groupExpenses.getMonthSummary(2026, 11)).payableUnconverted).toEqual([
      { groupId: jpy.id, currency: "JPY", amount: 1500 },
    ]);
  });
});
