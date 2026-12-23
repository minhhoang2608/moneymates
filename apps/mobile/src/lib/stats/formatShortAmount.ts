/** Half-up integer division for non-negative integers. */
function divRound(n: number, d: number): number {
  return Math.floor((2 * n + d) / (2 * d));
}

function scaled(n: number, unit: number, suffix: string): string {
  const tenths = divRound(n, unit / 10);
  const whole = Math.floor(tenths / 10);
  const frac = tenths % 10;
  return frac ? `${whole},${frac}${suffix}` : `${whole}${suffix}`;
}

/**
 * Display only: short amount for the Home calendar. Integer VND in.
 * - below 1.000: plain ("500")
 * - below 1.000.000: thousands, rounded half-up to the nearest k ("120k", "2k" for 1.500)
 * - from 1.000.000: millions with one comma decimal, half-up, ",0" dropped ("1,2tr", "1tr", "12,5tr")
 * - from 1.000.000.000: billions the same way ("1,2tỷ")
 * Values that round up to the next unit move to it (999.500 -> "1tr"). Negatives get a "-" prefix.
 */
export function formatShortAmount(vnd: number): string {
  if (!Number.isSafeInteger(vnd)) throw new RangeError("Amount must be integer VND");
  if (vnd < 0) return `-${formatShortAmount(-vnd)}`;
  if (vnd < 1_000) return String(vnd);
  if (vnd < 1_000_000) {
    const k = divRound(vnd, 1_000);
    if (k < 1_000) return `${k}k`;
  }
  if (vnd < 1_000_000_000) {
    const tenths = divRound(vnd, 100_000);
    if (tenths < 10_000) return scaled(vnd, 1_000_000, "tr");
  }
  return scaled(vnd, 1_000_000_000, "tỷ");
}
