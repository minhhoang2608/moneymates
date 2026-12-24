import { formatVnd } from "./formatVnd";

/** Formats an integer in the currency's smallest unit: VND "1.250.000đ", USD 1250 → "12,50 USD". */
export function formatMoney(amount: number, currency: { code: string; minorDigits: number }): string {
  if (!Number.isSafeInteger(amount)) {
    throw new RangeError(`formatMoney expects a safe integer, got ${amount}`);
  }
  if (currency.code === "VND") return formatVnd(amount);
  const abs = Math.abs(amount);
  const factor = 10 ** currency.minorDigits;
  const whole = Math.floor(abs / factor);
  const frac = abs - whole * factor;
  const wholeText = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const fracText = currency.minorDigits > 0 ? `,${String(frac).padStart(currency.minorDigits, "0")}` : "";
  return `${amount < 0 ? "-" : ""}${wholeText}${fracText} ${currency.code}`;
}
