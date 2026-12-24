import { parseMoneyInput } from "./parseMoneyInput";

/** Exchange rates are stored as đồng per 1 unit of the currency × RATE_SCALE. */
export const RATE_SCALE = 10_000;
const RATE_DIGITS = 4;

export type ParseExchangeRateResult = { ok: true; rateX10000: number } | { ok: false };

/** Parses typed text ("170,5", "26.000") into a rate × 10 000. Rejects empty, non-numeric and ≤ 0. */
export function parseExchangeRate(text: string): ParseExchangeRateResult {
  const r = parseMoneyInput(text, RATE_DIGITS);
  return r.ok ? { ok: true, rateX10000: r.minor } : { ok: false };
}

/** Formats a stored rate for display and editing: "170,5", "26.000". Round-trips with `parseExchangeRate`. */
export function formatExchangeRate(rateX10000: number): string {
  const whole = Math.floor(rateX10000 / RATE_SCALE);
  const frac = String(rateX10000 % RATE_SCALE)
    .padStart(RATE_DIGITS, "0")
    .replace(/0+$/, "");
  const intText = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return frac ? `${intText},${frac}` : intText;
}

/**
 * Converts original-currency minor units to VND, rounded half up to 1đ (half away from zero for negatives).
 * BigInt math, so no precision is lost.
 */
export function toVnd(minor: number, currency: { minorDigits: number }, rateX10000: number): number {
  if (!Number.isSafeInteger(minor)) throw new RangeError("minor must be a safe integer");
  if (!Number.isSafeInteger(rateX10000) || rateX10000 <= 0)
    throw new RangeError("rate must be a positive safe integer");
  const neg = minor < 0;
  const abs = BigInt(neg ? -minor : minor);
  const den = 10n ** BigInt(currency.minorDigits) * BigInt(RATE_SCALE);
  const q = (abs * BigInt(rateX10000) * 2n + den) / (den * 2n);
  const result = neg ? -q : q;
  if (result > BigInt(Number.MAX_SAFE_INTEGER) || result < -BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new RangeError("VND amount is too large");
  }
  return Number(result);
}
