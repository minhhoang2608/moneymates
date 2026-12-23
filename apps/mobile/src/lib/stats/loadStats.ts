import type { Repositories } from "@/db/RepositoriesProvider";
import { monthBounds } from "@/lib/history/filter";

import { categoryBreakdown, type Breakdown } from "./breakdown";
import { shiftMonthKey } from "./monthKey";
import { monthlyTrend, type TrendPoint } from "./trend";

type Repos = Pick<Repositories, "transactions" | "categories" | "groupExpenses">;

/** Category totals for a "YYYY-MM" month. Read-only, offline. */
export async function loadCategoryBreakdown(
  repos: Repos,
  month: string,
  kind: "expense" | "income",
): Promise<Breakdown> {
  const [shares, cats] = await Promise.all([
    kind === "expense" ? repos.groupExpenses.mySharesInMonth(month) : Promise.resolve([]),
    repos.categories.listByKind(kind),
  ]);
  return categoryBreakdown({
    txns: [],
    myShares: shares,
    month,
    kind,
    categoryNames: Object.fromEntries(cats.map((c) => [c.id, c.name])),
  });
}

/** Expense totals for the `count` months ending at `endMonth`, oldest first. */
export async function loadMonthlyTrend(repos: Repos, endMonth: string, count = 6): Promise<TrendPoint[]> {
  const months = Array.from({ length: count }, (_, i) => shiftMonthKey(endMonth, -(count - 1 - i)));
  const from = monthBounds(months[0]).from;
  const to = monthBounds(endMonth).to;
  const shares = await repos.groupExpenses.mySharesInRange(from, to);
  return monthlyTrend({ txns: [], myShares: shares, endMonth, count });
}
