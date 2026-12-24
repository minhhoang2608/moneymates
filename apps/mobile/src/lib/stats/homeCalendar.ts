import type { Unconverted } from "./fxTotals";
import { alertLevel, type AlertLevel } from "./alert";
import { shiftMonthKey } from "./monthKey";

const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

export type HomeMonthSummary = {
  /** My share of group expenses this month, integer VND. */
  total: number;
  previousTotal: number;
  /** "Còn được nhận": what others still owe me, across all live groups. */
  receivable: number;
  /** Month-over-month change in basis points (3000 = +30%); null when last month is 0. */
  changeBp: number | null;
  alert: AlertLevel;
  /** This month's share of groups without an exchange rate, in each group's currency. Not part of any total. */
  unconverted: Unconverted[];
  /** What I owe in groups without a rate (positive amounts, group currency). Not part of "Bạn cần trả". */
  payableUnconverted: Unconverted[];
};

/** "YYYY-MM" for a year and 1-based month. */
export function monthKeyFor(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, "0")}`;
}

export function previousMonthKey(month: string): string {
  return shiftMonthKey(month, -1);
}

/** Integer basis points of (this - last) / last, rounded half away from zero; null when last <= 0. */
export function monthChangeBp(thisMonth: number, lastMonth: number): number | null {
  if (!Number.isSafeInteger(thisMonth) || !Number.isSafeInteger(lastMonth)) {
    throw new Error("Amounts must be integer VND");
  }
  if (lastMonth <= 0) return null;
  const num = (thisMonth - lastMonth) * 10_000;
  const q = Math.floor((2 * Math.abs(num) + lastMonth) / (2 * lastMonth));
  return num < 0 ? -q : q;
}

export function buildMonthSummary(
  total: number,
  previousTotal: number,
  receivable: number,
  unconverted: Unconverted[] = [],
  payableUnconverted: Unconverted[] = [],
): HomeMonthSummary {
  return {
    total,
    previousTotal,
    receivable,
    changeBp: monthChangeBp(total, previousTotal),
    alert: alertLevel(total, previousTotal),
    unconverted,
    payableUnconverted,
  };
}

/** UTC instants of a Vietnam-local day `YYYY-MM-DD` and the next day's start. */
export function dayBounds(date: string): { from: string; to: string } {
  const [y, m, d] = date.split("-").map(Number);
  const start = Date.UTC(y, m - 1, d) - VN_OFFSET_MS;
  return { from: new Date(start).toISOString(), to: new Date(start + 24 * 60 * 60 * 1000).toISOString() };
}
