import { vi } from "@/i18n/vi";

import type { Currency } from "../currency";
import { convertGroupBuckets, type Unconverted } from "./fxTotals";

function parts(date: string): [number, number, number] {
  const [y, m, d] = date.split("-").map(Number);
  return [y, m, d];
}

/** True for a real calendar day written `YYYY-MM-DD`. */
export function isLocalDate(date: string | undefined): date is string {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const [y, m, d] = parts(date);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/** Moves a `YYYY-MM-DD` day by whole days. Pure calendar maths, so time zones can't shift it. */
export function shiftLocalDate(date: string, delta: number): string {
  const [y, m, d] = parts(date);
  const dt = new Date(Date.UTC(y, m - 1, d + delta));
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${dt.getUTCFullYear()}-${mm}-${dd}`;
}

/** "Thứ Hai, 21/12". */
export function formatDayTitle(date: string): string {
  const [y, m, d] = parts(date);
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${vi.history.weekdays[wd]}, ${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}`;
}

/** My total share (integer VND) and the number of expenses of a day. */
export function daySummary(rows: { my_share: number }[]): { myShare: number; count: number } {
  return { myShare: rows.reduce((a, r) => a + r.my_share, 0), count: rows.length };
}

/** The given local day at the current local time of day. */
export function localDateToDate(date: string, now: Date = new Date()): Date {
  const [y, m, d] = parts(date);
  return new Date(y, m - 1, d, now.getHours(), now.getMinutes(), 0, 0);
}

/** Currency and exchange rate (× 10 000, null when unset) of a group. */
export type GroupFx = { name: string; currency: string; rate: number | null };

/**
 * My share of a day in VND. Shares are converted once per (group, category) bucket, like the day cell, so the popup
 * total equals the cell. Shares of foreign groups without a rate are left out and returned in `unconverted`.
 */
export function dayFxSummary(
  rows: { group_id: string | null; category_id: string; my_share: number }[],
  groupFx: ReadonlyMap<string, GroupFx>,
  own: readonly Currency[] = [],
): { myShare: number; count: number; unconverted: Unconverted[] } {
  const buckets = new Map<
    string,
    { groupId: string; currency: string; rate: number | null; key: string; amount: number }
  >();
  for (const r of rows) {
    const fx = r.group_id ? groupFx.get(r.group_id) : undefined;
    const groupId = r.group_id ?? "";
    const k = `${groupId}|${r.category_id}`;
    const b = buckets.get(k) ?? {
      groupId,
      currency: fx?.currency ?? "VND",
      rate: fx?.rate ?? null,
      key: "day",
      amount: 0,
    };
    b.amount += r.my_share;
    buckets.set(k, b);
  }
  const { totals, unconverted } = convertGroupBuckets([...buckets.values()], own);
  return { myShare: totals.get("day") ?? 0, count: rows.length, unconverted };
}
