import { currencyOf, type Currency } from "../currency";
import { toVnd } from "../money/exchangeRate";

/** An amount of a group without an exchange rate, in the group's own currency (minor units). Never added to VND. */
export type Unconverted = { groupId: string; currency: string; amount: number };

/** One aggregated bucket of my share: a group, a key (day, month, category…) and the sum in the group's currency. */
export type GroupBucket = {
  groupId: string;
  currency: string;
  /** Rate × 10 000, null when the group has none. */
  rate: number | null;
  key: string;
  amount: number;
};

/**
 * Converts each (group, key) bucket once with `toVnd` and adds the results per key. VND groups pass through
 * unchanged. Buckets of foreign groups without a rate go to `unconverted`, summed per group, ordered by currency then
 * group id, zeros left out.
 */
export function convertGroupBuckets(
  rows: GroupBucket[],
  ownCurrencies: readonly Currency[] = [],
): { totals: Map<string, number>; unconverted: Unconverted[] } {
  const totals = new Map<string, number>();
  const raw = new Map<string, Unconverted>();
  for (const r of rows) {
    if (r.currency === "VND") {
      totals.set(r.key, (totals.get(r.key) ?? 0) + r.amount);
    } else if (r.rate === null || r.rate === undefined) {
      const cur = raw.get(r.groupId) ?? { groupId: r.groupId, currency: r.currency, amount: 0 };
      cur.amount += r.amount;
      raw.set(r.groupId, cur);
    } else {
      const vnd = toVnd(r.amount, currencyOf(r.currency, ownCurrencies), r.rate);
      totals.set(r.key, (totals.get(r.key) ?? 0) + vnd);
    }
  }
  const unconverted = [...raw.values()]
    .filter((u) => u.amount !== 0)
    .sort((a, b) => a.currency.localeCompare(b.currency) || a.groupId.localeCompare(b.groupId));
  return { totals, unconverted };
}
