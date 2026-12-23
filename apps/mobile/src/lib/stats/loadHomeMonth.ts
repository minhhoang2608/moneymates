import type { Repositories } from "@/db/RepositoriesProvider";

import type { HomeMonthSummary } from "./homeCalendar";

export type HomeMonth = { dayTotals: Record<number, number>; summary: HomeMonthSummary };

/** Everything the Home calendar needs for one month (`month` is 1-12). */
export async function loadHomeMonth(
  repos: Pick<Repositories, "groupExpenses">,
  year: number,
  month: number,
  loadReceivable?: () => Promise<number>,
): Promise<HomeMonth> {
  const [dayTotals, summary] = await Promise.all([
    repos.groupExpenses.getDayTotals(year, month),
    repos.groupExpenses.getMonthSummary(year, month, loadReceivable),
  ]);
  return { dayTotals, summary };
}
