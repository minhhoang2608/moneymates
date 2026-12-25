import type { QueryClient } from "@tanstack/react-query";

import type { Repositories } from "@/db/RepositoriesProvider";
import { repoScope } from "@/db/trackWrites";
import { defaultFilters, monthBounds, toTransactionFilter, type HistoryFilters } from "@/lib/history";
import { dayBounds } from "@/lib/stats/homeCalendar";

/** Expenses read per page. A page is extended to the end of its last day. */
export const HISTORY_PAGE_SIZE = 30;

type Range = { from: string; to: string };
type Repos = Pick<Repositories, "transactions" | "categories" | "groupExpenses"> & {
  groupRepo: Repositories["groups"];
};

/** Date range of the unconverted row: the day, else the month, else all time. */
export function unconvertedRange(f: HistoryFilters): Range {
  if (f.day) return dayBounds(f.day);
  if (f.month) return monthBounds(f.month);
  return { from: "0000", to: "9999" };
}

/** Query key of the first Lịch sử page: the filters, the date range and both data versions. */
export function historyFirstKey(
  scope: number,
  filters: HistoryFilters,
  range: Range,
  dataVersion: number,
  changes: number,
) {
  return ["history-first", scope, JSON.stringify(filters), range.from, range.to, dataVersion, changes] as const;
}

/** First page, categories, groups and the unconverted rows of Lịch sử, read together. */
export function loadHistoryFirst(repos: Repos, filters: HistoryFilters, range: Range) {
  return Promise.all([
    repos.transactions.listHistoryPage(toTransactionFilter(filters), null, HISTORY_PAGE_SIZE),
    repos.categories.listByKind("expense"),
    repos.groupRepo.listGroups(),
    repos.groupExpenses.myUnconvertedInRange(range.from, range.to),
  ]).then(([page, cats, gs, unc]) => ({ page, cats, gs, unc }));
}

/** Warms the default Lịch sử view (this month), so the tab renders from the cache the first time it opens. */
export function prefetchHistoryFirst(
  queryClient: QueryClient,
  repos: Repositories,
  dataVersion: number,
  changes: number,
) {
  const filters = defaultFilters();
  const range = unconvertedRange(filters);
  return queryClient.prefetchQuery({
    queryKey: historyFirstKey(repoScope(repos), filters, range, dataVersion, changes),
    queryFn: () => loadHistoryFirst({ ...repos, groupRepo: repos.groups }, filters, range),
    staleTime: 30_000,
  });
}
