import { emptyFilters, toTransactionFilter, type HistoryFilters } from "@/lib/history/filter";
import { buildGroupsPage } from "@/lib/group/groupsPage";
import { parseMateExpense, type MateGroup } from "@/lib/mate";
import { formatTiming, measure } from "@/lib/perf/measure";
import { PERF_TARGET_MS } from "@/lib/perf/targets";
import { loadHomeMonth } from "@/lib/stats/loadHomeMonth";
import { loadOverview } from "@/lib/stats/loadOverview";
import { catId } from "@/testing/repoTestUtils";

import { buildPerfDataset, PERF_SEARCH_WORD } from "../perf/perfDataset";
import { seedPerfData } from "../perf/seedPerfData";
import {
  createCategoryRepository,
  createGroupExpenseRepository,
  createGroupRepository,
  createSettlementRepository,
  createTransactionRepository,
} from "../repositories";
import type { AnyDb } from "../seed";
import { openTestDb } from "../testing/testDb";

/**
 * These checks time the queries and on-device rules, not rendering, on better-sqlite3 in the CI container. Shared
 * runners are noisy, so a check fails only above target × CI_MARGIN. The real targets are measured on a phone.
 */
const CI_MARGIN = 2;
const NOW = new Date("2026-12-15T05:00:00Z");
const MONTH = "2026-12";

describe("performance targets on the seeded data set (#580)", () => {
  const data = buildPerfDataset();
  const a = openTestDb().db as unknown as AnyDb;
  const repos = {
    transactions: createTransactionRepository(a),
    groupExpenses: createGroupExpenseRepository(a),
    categories: createCategoryRepository(a),
    groups: createGroupRepository(a),
    settlements: createSettlementRepository(a),
  };
  const lines: string[] = [];

  beforeAll(async () => {
    await seedPerfData(a, data);
  });
  // Printed once, so the CI log always shows the durations (AC2).
  afterAll(() => process.stdout.write(`\nPerformance timings (#580)\n  ${lines.join("\n  ")}\n`));

  async function check(name: string, targetMs: number, fn: () => Promise<unknown> | unknown) {
    const budget = targetMs * CI_MARGIN;
    const timing = await measure(name, fn);
    lines.push(formatTiming(timing, budget));
    expect(timing.medianMs).toBeLessThan(budget);
  }
  const page = (f: Partial<HistoryFilters>) =>
    repos.transactions.listHistoryPage(toTransactionFilter({ ...emptyFilters, ...f }), null, 30);

  it("Home shows its totals within the cold start target", async () => {
    const [home, overview] = await Promise.all([loadHomeMonth(repos, 2026, 12), loadOverview(repos, { now: NOW })]);
    expect(home.summary.total).toBeGreaterThan(0);
    expect(home.summary.receivable).toBeGreaterThan(0);
    expect(overview.overview.expenseTotal).toBe(home.summary.total);
    await check("Home totals", PERF_TARGET_MS.coldStart, () =>
      Promise.all([loadHomeMonth(repos, 2026, 12), loadOverview(repos, { now: NOW }), repos.groups.listGroups()]),
    );
  });

  it("changing the month stays within its target", async () => {
    let month = 0;
    const next = () => (month++ % 11) + 1;
    await check("Month change, day totals", PERF_TARGET_MS.monthChange, () =>
      repos.groupExpenses.getDayTotals(2026, next()),
    );
    await check("Month change with Còn được nhận", PERF_TARGET_MS.monthChange, () =>
      loadHomeMonth(repos, 2026, next()),
    );
  });

  it("the Nhóm page stays within the tab target", async () => {
    const load = async () =>
      buildGroupsPage(await repos.groups.listGroups(), await repos.settlements.listOpenBalances(), NOW);
    const all = await load();
    expect(all.active.length + all.ended.length).toBe(data.groups.length);
    expect(all.receivable).toBe(await repos.settlements.totalReceivable());
    await check("Nhóm page", PERF_TARGET_MS.tapResponse, load);
  });

  it("the day popup query stays within its target", async () => {
    expect((await repos.groupExpenses.getExpensesForDay("2026-12-10")).length).toBeGreaterThan(0);
    await check("Day popup", PERF_TARGET_MS.tapResponse, () => repos.groupExpenses.getExpensesForDay("2026-12-10"));
  });

  it("Lịch sử first page, filters and search stay within their target", async () => {
    const filter = { month: MONTH, groupId: data.groups[0].id! };
    const category = { categoryId: catId("Ăn uống") };
    expect((await page({ month: MONTH })).rows.length).toBeGreaterThanOrEqual(30);
    expect((await page(filter)).rows.length).toBeGreaterThan(0);
    expect((await page(category)).rows.length).toBeGreaterThanOrEqual(30);
    expect((await page({ search: PERF_SEARCH_WORD })).rows.length).toBeGreaterThanOrEqual(30);
    expect((await page({ search: "không có" })).rows).toEqual([]);

    await check("Lịch sử first page", PERF_TARGET_MS.history, () => page({ month: MONTH }));
    await check("Lịch sử first page, all months", PERF_TARGET_MS.history, () => page({}));
    await check("Lịch sử filter by month and group", PERF_TARGET_MS.history, () => page(filter));
    await check("Lịch sử filter by category", PERF_TARGET_MS.history, () => page(category));
    await check("Lịch sử search", PERF_TARGET_MS.history, () => page({ search: PERF_SEARCH_WORD }));
    await check("Lịch sử search without a match", PERF_TARGET_MS.history, () => page({ search: "không có" }));
  });

  it("Mate rules stay within their target", async () => {
    const groups: MateGroup[] = data.groups.map((g) => ({
      id: g.id!,
      name: g.name,
      members: data.members
        .filter((m) => m.group_id === g.id)
        .map((m) => ({ id: m.id, name: m.name ?? "", isMe: m.is_me === true })),
    }));
    const categories = await repos.categories.listByKind("expense");
    const parse = () =>
      parseMateExpense("An trả lẩu 800k hôm qua", { groups, currentGroupId: groups[0].id, categories, now: NOW });
    expect(parse()).toMatchObject({ kind: "ready", draft: { amount: 800_000 } });
    await check("Mate rules", PERF_TARGET_MS.mateRules, parse);
  });

  it("saving, editing and deleting an expense stay within their target", async () => {
    const members = data.members.filter((m) => m.group_id === data.groups[0].id);
    const input = {
      groupId: data.groups[0].id!,
      amount: 500_000,
      payerMemberId: members[0].id,
      splitMode: "equal" as const,
      shares: members.map((m) => ({ memberId: m.id })),
      occurredAt: NOW.toISOString(),
    };
    await check("Save expense", PERF_TARGET_MS.saveExpense, () => repos.groupExpenses.createGroupExpense(input));
    const row = await repos.groupExpenses.createGroupExpense(input);
    let amount = 500_000;
    await check("Edit expense", PERF_TARGET_MS.saveExpense, () =>
      repos.groupExpenses.updateGroupExpense(row.id, { amount: (amount += 1000) }),
    );
    const doomed = await Promise.all(Array.from({ length: 6 }, () => repos.groupExpenses.createGroupExpense(input)));
    await check("Delete expense", PERF_TARGET_MS.saveExpense, () =>
      repos.groupExpenses.softDeleteExpense(doomed.pop()!.id),
    );
  });
});
