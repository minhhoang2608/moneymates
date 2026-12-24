import type { Repositories } from "@/db/RepositoriesProvider";
import type { HistoryRowData } from "@/db/repositories";

import { vi } from "@/i18n/vi";

import type { Unconverted } from "./fxTotals";
import { monthKeyOf } from "./monthKey";
import type { MyShareSource } from "./myShareSource";
import { buildOverview, prevMonthKey, type Overview } from "./overview";

export const RECENT_COUNT = 5;

export type OverviewExpense = {
  id: string;
  title: string;
  amount: number;
  myShare: number;
  groupName: string;
  /** Group id, to look up its currency and rate. */
  groupId: string | null;
  payerName: string;
  category: { name: string; icon: string; color: string } | null;
};

export type OverviewData = {
  month: string;
  overview: Overview;
  recent: OverviewExpense[];
  hasAny: boolean;
  /** This month's share of groups without a rate, in each group's currency. Not in `overview`. */
  unconverted: Unconverted[];
};

/** Read-only, offline: SQL totals for this and last month feed the pure stats functions, plus the latest expenses. */
export async function loadOverview(
  repos: Pick<Repositories, "transactions" | "categories" | "groupExpenses">,
  opts: { now?: Date; myShares?: MyShareSource } = {},
): Promise<OverviewData> {
  const month = monthKeyOf((opts.now ?? new Date()).toISOString());
  const last = prevMonthKey(month);
  const myShares = opts.myShares ?? repos.groupExpenses.myCategoryTotalsInMonth;
  const [page, exp, shares, lastShares, unconverted] = await Promise.all([
    // The first Lịch sử page: live groups only, with my share, the group and the payer.
    repos.transactions.listHistoryPage({}, null, RECENT_COUNT),
    repos.categories.listByKind("expense"),
    myShares(month),
    myShares(last),
    repos.groupExpenses.myUnconvertedInMonth(month),
  ]);
  const categoryNames = Object.fromEntries(exp.map((c) => [c.id, c.name]));
  const categories = new Map(exp.map((c) => [c.id, c]));
  const toExpense = (r: HistoryRowData): OverviewExpense => {
    const c = categories.get(r.category_id);
    return {
      id: r.id,
      title: r.note || c?.name || "",
      amount: r.amount,
      myShare: r.my_share,
      groupName: r.groupName,
      groupId: r.group_id,
      // My own member row has no name of its own.
      payerName: r.payerName || vi.groups.me,
      category: c ? { name: c.name, icon: c.icon, color: c.color } : null,
    };
  };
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
    recent: page.rows.slice(0, RECENT_COUNT).map(toExpense),
    hasAny: page.rows.length > 0,
    unconverted,
  };
}
