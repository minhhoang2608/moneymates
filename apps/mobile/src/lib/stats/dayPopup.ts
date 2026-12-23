const WEEKDAYS = ["Chủ Nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"];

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
  return `${WEEKDAYS[wd]}, ${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}`;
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
