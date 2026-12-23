const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

export type YearMonth = { year: number; month: number };

/** Monday-first month layout: `blanks` empty cells before day 1, then `days` day cells. `month` is 1-12. */
export function buildMonthGrid(year: number, month: number): { blanks: number; days: number } {
  const firstDow = new Date(Date.UTC(year, month - 1, 1)).getUTCDay(); // 0 = Sunday
  return { blanks: (firstDow + 6) % 7, days: new Date(Date.UTC(year, month, 0)).getUTCDate() };
}

/** Moves a month by `delta` months, rolling the year over. */
export function shiftMonth(ym: YearMonth, delta: number): YearMonth {
  const index = ym.year * 12 + (ym.month - 1) + delta;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

/** Today's Vietnam-local date. */
export function vnToday(now: Date): { year: number; month: number; day: number } {
  const d = new Date(now.getTime() + VN_OFFSET_MS);
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
}

export function currentVnMonth(now: Date): YearMonth {
  const { year, month } = vnToday(now);
  return { year, month };
}
