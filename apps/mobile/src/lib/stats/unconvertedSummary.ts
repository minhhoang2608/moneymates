import { currencyOf, type Currency } from "../currency";
import { formatMoney } from "../money/formatMoney";
import type { Unconverted } from "./fxTotals";

export type UnconvertedSummary = {
  /** Amounts per currency, ordered by code, joined with " · ". */
  text: string;
  /** Names of the groups that hold unconverted amounts, in item order, each once. */
  groupNames: string[];
  /** The group with the largest absolute amount (the first one on a tie). */
  targetGroupId: string;
};

/** Sums unconverted amounts per currency for the "Chưa quy đổi" row. Null when there is nothing to show. */
export function summarizeUnconverted(
  items: readonly Unconverted[],
  groups: ReadonlyMap<string, string>,
  own: readonly Currency[] = [],
): UnconvertedSummary | null {
  const sums = new Map<string, number>();
  for (const i of items) sums.set(i.currency, (sums.get(i.currency) ?? 0) + i.amount);
  const parts = [...sums.entries()]
    .filter(([, amount]) => amount !== 0)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([code, amount]) => formatMoney(amount, currencyOf(code, own)));
  if (parts.length === 0) return null;

  let target = items[0];
  for (const i of items) if (Math.abs(i.amount) > Math.abs(target.amount)) target = i;
  const names = [...new Set(items.map((i) => groups.get(i.groupId)).filter((n): n is string => !!n))];
  return { text: parts.join(" · "), groupNames: names, targetGroupId: target.groupId };
}
