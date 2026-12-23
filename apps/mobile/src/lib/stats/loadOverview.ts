import type { Repositories } from "@/db/RepositoriesProvider";
import type { TransactionRow } from "@/db/repositories";
import { monthBounds } from "@/lib/history/filter";

import { monthKeyOf } from "./monthKey";
import type { MyShareSource } from "./myShareSource";
import { buildOverview, prevMonthKey, type Overview } from "./overview";

export const RECENT_COUNT = 5;

export type OverviewData = {
  month: string;
  overview: Overview;
  recent: TransactionRow[];
  categoryNames: Record<string, string>;
  hasAny: boolean;
};

/** Read-only, offline: queries SQLite for this and last month and feeds the pure stats functions. */
export async function loadOverview(
  repos: Pick<Repositories, "transactions" | "categories" | "groupExpenses">,
  opts: { now?: Date; myShares?: MyShareSource } = {},
): Promise<OverviewData> {
  const month = monthKeyOf((opts.now ?? new Date()).toISOString());
  const last = prevMonthKey(month);
  const myShares = opts.myShares ?? repos.groupExpenses.mySharesInMonth;
  const [recent, any, exp, shares, lastShares] = await Promise.all([
    repos.transactions.list({ groupOnly: true, limit: RECENT_COUNT }),
    repos.transactions.list({ groupOnly: true, limit: 1 }),
    repos.categories.listByKind("expense"),
    myShares(month),
    myShares(last),
  ]);
  const categoryNames = Object.fromEntries(exp.map((c) => [c.id, c.name]));
  return {
    month,
    overview: buildOverview({
      txns: [],
      lastTxns: [],
      myShares: shares,
      lastMyShares: lastShares,
      categoryNames,
      month,
    }),
    recent,
    categoryNames,
    hasAny: any.length > 0,
  };
}
