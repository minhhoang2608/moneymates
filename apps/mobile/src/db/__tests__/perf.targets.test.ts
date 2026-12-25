import { emptyFilters, monthBounds, toTransactionFilter, type HistoryFilters } from "@/lib/history/filter";
import { buildGroupsPage } from "@/lib/group/groupsPage";
import { parseMateExpense, type MateGroup } from "@/lib/mate";
import type { MateQuery } from "@/lib/mate/parseQuery";
import { answerMateQuery } from "@/lib/mate/queries";
import { formatTiming, measure } from "@/lib/perf/measure";
import { PERF_TARGET_MS } from "@/lib/perf/targets";
import { loadHomeMonth } from "@/lib/stats/loadHomeMonth";
import { loadOverview } from "@/lib/stats/loadOverview";
import { loadCategoryBreakdown, loadMonthlyTrend } from "@/lib/stats/loadStats";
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
  const { sqlite, db } = openTestDb();
  const a = db as unknown as AnyDb;
  const repos = {
    transactions: createTransactionRepository(a),
    groupExpenses: createGroupExpenseRepository(a),
    categories: createCategoryRepository(a),
    groups: createGroupRepository(a),
    settlements: createSettlementRepository(a),
  };
  const mateGroups: MateGroup[] = data.groups.map((g) => ({
    id: g.id!,
    name: g.name,
    members: data.members
      .filter((m) => m.group_id === g.id)
      .map((m) => ({ id: m.id, name: m.name ?? "", isMe: m.is_me === true })),
  }));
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
      Promise.all([loadHomeMonth(repos, 2026, 12), loadOverview(repos, { now: NOW }), repos.groups.countGroups()]),
    );
    await check("Còn được nhận", PERF_TARGET_MS.coldStart, () => repos.settlements.totalReceivable());
  });

  it("opening the add sheet or Mate reads its groups within the tap target", async () => {
    await check("Add sheet and Mate, group data", PERF_TARGET_MS.tapResponse, () =>
      Promise.all([
        repos.groups.listGroups(),
        repos.transactions.lastUsedTarget(),
        repos.transactions.lastRecordedAtByGroup(),
        repos.categories.listByKind("expense"),
      ]),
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
    const categories = await repos.categories.listByKind("expense");
    const parse = () =>
      parseMateExpense("An trả lẩu 800k hôm qua", {
        groups: mateGroups,
        currentGroupId: mateGroups[0].id,
        categories,
        now: NOW,
      });
    expect(parse()).toMatchObject({ kind: "ready", draft: { amount: 800_000 } });
    await check("Mate rules", PERF_TARGET_MS.mateRules, parse);
    // The payer in the middle of the sentence (#1020) is just as fast.
    const midPayer = () =>
      parseMateExpense("Taxi ra sân bay An trả hết 800k", {
        groups: mateGroups,
        currentGroupId: mateGroups[0].id,
        categories,
        now: NOW,
      });
    expect(midPayer().kind).not.toBe("no_group");
    await check("Mate rules, payer in the middle", PERF_TARGET_MS.mateRules, midPayer);
  });

  it("Mate answers number questions within their target", async () => {
    const categories = await repos.categories.listByKind("expense");
    const group = mateGroups[0];
    const questions: [string, MateQuery][] = [
      ["who owes me", { type: "owed_to_me", filter: {} }],
      ["group total", { type: "group_total", filter: {} }],
      ["one member", { type: "group_total", filter: { memberId: group.members[1].id } }],
      ["by category", { type: "by_category", filter: {} }],
      ["by day", { type: "by_day", filter: {}, largestFirst: true }],
      ["recent", { type: "recent", filter: {} }],
    ];
    for (const [name, query] of questions) {
      const ask = () => answerMateQuery(repos, query, { group, categories, now: NOW, nameGroup: false });
      expect((await ask()).answer).toBeDefined();
      await check(`Mate question, ${name}`, PERF_TARGET_MS.mateRules, ask);
    }
  });

  it("the queries are served by the indexes of migration 0014 (#581 AC6)", () => {
    const plan = (query: string) =>
      (sqlite.prepare(`explain query plan ${query}`).all("x") as { detail: string }[]).map((r) => r.detail).join("\n");
    expect(plan("select sum(amount) from expense_shares where member_id = ? and deleted_at is null")).toMatch(
      /USING COVERING INDEX expense_shares_member_id_deleted_at_idx/,
    );
    expect(plan("select max(created_at) from transactions where group_id = ? and deleted_at is null")).toMatch(
      /USING COVERING INDEX transactions_group_id_deleted_at_idx/,
    );
    expect(plan("select 1 from transactions where paid_by_member_id = ? and deleted_at is null")).toMatch(
      /USING COVERING INDEX transactions_paid_by_member_id_deleted_at_idx/,
    );
  });

  it("the faster queries give the same results as reading every row", async () => {
    const live = data.transactions.filter((t) => t.deleted_at == null);
    const newest = live.reduce((x, y) => (y.created_at! >= x.created_at! ? y : x));
    expect(await repos.transactions.lastUsedTarget()).toEqual({
      target: { groupId: newest.group_id },
      at: newest.created_at,
    });
    const summaries = await Promise.all(data.groups.map((g) => repos.settlements.getGroupSummary(g.id!)));
    const receivable = summaries
      .flatMap((x) => x.items)
      .reduce((sum, i) => sum + (i.direction === "pay_to_me" ? i.remaining : 0), 0);
    expect(await repos.settlements.totalReceivable()).toBe(receivable);

    const found: string[] = [];
    let cursor: Awaited<ReturnType<typeof page>>["cursor"] = null;
    do {
      const next = await repos.transactions.listHistoryPage({ search: PERF_SEARCH_WORD.toUpperCase() }, cursor, 200);
      found.push(...next.rows.map((r) => r.id));
      cursor = next.cursor;
    } while (cursor);
    const expected = live.filter((t) => (t.note ?? "").toLocaleLowerCase("vi").includes(PERF_SEARCH_WORD));
    expect(new Set(found).size).toBe(found.length);
    expect(found.sort()).toEqual(expected.map((t) => t.id).sort());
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

describe("performance targets with foreign groups (#886)", () => {
  const data = buildPerfDataset({ foreignGroups: true });
  const { db } = openTestDb();
  const a = db as unknown as AnyDb;
  const repos = {
    transactions: createTransactionRepository(a),
    groupExpenses: createGroupExpenseRepository(a),
    categories: createCategoryRepository(a),
    groups: createGroupRepository(a),
    settlements: createSettlementRepository(a),
  };

  beforeAll(async () => {
    await seedPerfData(a, data);
  });

  async function check(name: string, targetMs: number, fn: () => Promise<unknown> | unknown) {
    const budget = targetMs * CI_MARGIN;
    const timing = await measure(name, fn);
    process.stdout.write(`${formatTiming(timing, budget)}\n`);
    expect(timing.medianMs).toBeLessThan(budget);
  }

  it("totals convert the USD group and list the JPY group apart", async () => {
    const home = await loadHomeMonth(repos, 2026, 12);
    expect(home.unconverted).toHaveLength(1);
    expect(home.unconverted[0].currency).toBe("JPY");
    const jpyId = data.groups[1].id;
    expect(home.unconverted[0].groupId).toBe(jpyId);
    const page = buildGroupsPage(await repos.groups.listGroups(), await repos.settlements.listOpenBalances(), NOW);
    expect(page.unconverted.every((u) => u.groupId === jpyId)).toBe(true);
    expect(page.receivable).toBe(await repos.settlements.totalReceivable());
  });

  it("month change, overview, stats and the Nhóm page stay within their targets", async () => {
    let month = 0;
    const next = () => (month++ % 11) + 1;
    await check("Month change, foreign groups", PERF_TARGET_MS.monthChange, () => loadHomeMonth(repos, 2026, next()));
    await check("Overview, foreign groups", PERF_TARGET_MS.coldStart, () => loadOverview(repos, { now: NOW }));
    await check("Stats breakdown, foreign groups", PERF_TARGET_MS.tapResponse, () =>
      loadCategoryBreakdown(repos, MONTH, "expense"),
    );
    await check("Stats trend, foreign groups", PERF_TARGET_MS.tapResponse, () => loadMonthlyTrend(repos, MONTH));
    await check("Nhóm page, foreign groups", PERF_TARGET_MS.tapResponse, async () =>
      buildGroupsPage(await repos.groups.listGroups(), await repos.settlements.listOpenBalances(), NOW),
    );
  });

  it("Lịch sử with foreign groups stays within its target (#898)", async () => {
    const hist = (f: Partial<HistoryFilters>) =>
      repos.transactions.listHistoryPage(toTransactionFilter({ ...emptyFilters, ...f }), null, 30);
    const { from, to } = monthBounds(MONTH);
    expect((await hist({ month: MONTH })).rows.length).toBeGreaterThan(0);
    expect((await repos.groupExpenses.myUnconvertedInRange(from, to)).length).toBeGreaterThan(0);
    await check("Lịch sử first page, foreign groups", PERF_TARGET_MS.history, () => hist({ month: MONTH }));
    await check("Lịch sử unconverted row, month", PERF_TARGET_MS.history, () =>
      repos.groupExpenses.myUnconvertedInRange(from, to),
    );
    await check("Lịch sử unconverted row, all time", PERF_TARGET_MS.history, () =>
      repos.groupExpenses.myUnconvertedInRange("0000", "9999"),
    );
    await check("Lịch sử filter, foreign groups", PERF_TARGET_MS.history, () =>
      hist({ month: MONTH, groupId: data.groups[1].id! }),
    );
    await check("Lịch sử search, foreign groups", PERF_TARGET_MS.history, () => hist({ search: PERF_SEARCH_WORD }));
  });
});
