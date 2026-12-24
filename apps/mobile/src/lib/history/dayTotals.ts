import type { Currency } from "../currency";
import { convertGroupBuckets, type GroupBucket } from "../stats/fxTotals";
import { dayKeyOf } from "./groupByDay";

export type DayTotalRow = {
  type: "expense" | "income";
  amount: number;
  currency: string;
  group_id: string | null;
  occurred_at: string;
  my_share?: number;
};

/**
 * My share per Vietnam-local day in VND. Each (group, day) bucket is converted once with the group's rate; VND rows
 * pass through, and rows of foreign groups without a rate are left out (they show in the "Chưa quy đổi" row).
 */
export function convertDayTotals(
  rows: readonly DayTotalRow[],
  rateByGroup: Readonly<Record<string, number | null>>,
  own: readonly Currency[] = [],
): Map<string, number> {
  const buckets = new Map<string, GroupBucket>();
  for (const r of rows) {
    if (r.type !== "expense") continue;
    const groupId = r.group_id ?? "";
    const day = dayKeyOf(r.occurred_at);
    const id = `${groupId}|${day}`;
    const b = buckets.get(id) ?? {
      groupId,
      currency: r.currency,
      rate: rateByGroup[groupId] ?? null,
      key: day,
      amount: 0,
    };
    b.amount += r.my_share ?? r.amount;
    buckets.set(id, b);
  }
  return convertGroupBuckets([...buckets.values()], own).totals;
}
