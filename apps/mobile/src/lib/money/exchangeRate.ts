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

export type VndToGroupResult = { ok: true; minor: number } | { ok: false; reason: "needs_rate" };

function validRate(rate: number | null | undefined): rate is number {
  return typeof rate === "number" && Number.isSafeInteger(rate) && rate > 0;
}

/** True when a group needs an exchange rate before VND amounts can be converted (never for VND groups). */
export function needsRate(group: { currency: string; exchange_rate: number | null | undefined }): boolean {
  return group.currency !== "VND" && !validRate(group.exchange_rate);
}

/**
 * Converts VND to the group currency's minor units at the group rate, rounded half up to the minor unit
 * (half away from zero for negatives). Without a valid rate it never converts and reports `needs_rate`.
 */
export function vndToGroupCurrency(
  vnd: number,
  rateX10000: number | null | undefined,
  decimals: number,
): VndToGroupResult {
  if (!Number.isSafeInteger(vnd)) throw new RangeError("vnd must be a safe integer");
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 4)
    throw new RangeError("decimals must be an integer from 0 to 4");
  if (!validRate(rateX10000)) return { ok: false, reason: "needs_rate" };
  const neg = vnd < 0;
  const abs = BigInt(neg ? -vnd : vnd);
  const rate = BigInt(rateX10000);
  const num = abs * 10n ** BigInt(decimals) * BigInt(RATE_SCALE);
  const q = (num * 2n + rate) / (rate * 2n);
  const result = neg ? -q : q;
  if (result > BigInt(Number.MAX_SAFE_INTEGER) || result < -BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new RangeError("group amount is too large");
  }
  return { ok: true, minor: Number(result) };
}

/** Like `vndToGroupCurrency`, but VND groups return the amount unchanged (any stray rate is ignored). */
export function vndToGroupAmount(
  vnd: number,
  group: { currency: string; exchange_rate: number | null | undefined },
  decimals: number,
): VndToGroupResult {
  if (group.currency === "VND") {
    if (!Number.isSafeInteger(vnd)) throw new RangeError("vnd must be a safe integer");
    return { ok: true, minor: vnd };
  }
  return vndToGroupCurrency(vnd, group.exchange_rate, decimals);
}
