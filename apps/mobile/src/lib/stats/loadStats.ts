import type { Repositories } from "@/db/RepositoriesProvider";
import { monthBounds } from "@/lib/history/filter";

import { categoryBreakdown, type Breakdown } from "./breakdown";
import type { Unconverted } from "./fxTotals";
import { shiftMonthKey } from "./monthKey";
import type { TrendPoint } from "./trend";

type Repos = Pick<Repositories, "transactions" | "categories" | "groupExpenses">;

/** Category totals for a "YYYY-MM" month. Read-only, offline. */
export async function loadCategoryBreakdown(
  repos: Repos,
  month: string,
  kind: "expense" | "income",
): Promise<Breakdown & { unconverted: Unconverted[] }> {
  const [shares, cats, unconverted] = await Promise.all([
    kind === "expense" ? repos.groupExpenses.mySharesInMonth(month) : Promise.resolve([]),
    repos.categories.listByKind(kind),
    kind === "expense" ? repos.groupExpenses.myUnconvertedInMonth(month) : Promise.resolve([]),
  ]);
  const breakdown = categoryBreakdown({
    txns: [],
    myShares: shares,
    month,
    kind,
    categoryNames: Object.fromEntries(cats.map((c) => [c.id, c.name])),
  });
  // Groups without a rate stay out of the breakdown and are reported apart.
  return { ...breakdown, unconverted };
}

/** Expense totals for the `count` months ending at `endMonth`, oldest first. */
export async function loadMonthlyTrend(repos: Repos, endMonth: string, count = 6): Promise<TrendPoint[]> {
  return (await loadMonthlyTrendDetail(repos, endMonth, count)).points;
}

/** The trend (converted amounts only) and what groups without a rate hold over the same months. */
export async function loadMonthlyTrendDetail(
  repos: Repos,
  endMonth: string,
  count = 6,
): Promise<{ points: TrendPoint[]; unconverted: Unconverted[] }> {
  const months = Array.from({ length: count }, (_, i) => shiftMonthKey(endMonth, -(count - 1 - i)));
  const from = monthBounds(months[0]).from;
  const to = monthBounds(endMonth).to;
  const [totals, unconverted] = await Promise.all([
    repos.groupExpenses.myMonthTotalsInRange(from, to),
    repos.groupExpenses.myUnconvertedInRange(from, to),
  ]);
  return { points: months.map((month) => ({ month, total: totals[month] ?? 0 })), unconverted };
}
