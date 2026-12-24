import { formatExchangeRate, toVnd } from "./exchangeRate";
import { formatVnd } from "./formatVnd";
import { vi } from "@/i18n/vi";

type Cur = { code: string; minorDigits: number };

/** "≈ 923.000đ" for a foreign-currency amount, or null for VND / a group without a rate. */
export function vndLine(amount: number, currency: Cur, rateX10000: number | null | undefined): string | null {
  if (currency.code === "VND" || !rateX10000 || rateX10000 <= 0) return null;
  try {
    return vi.fx.approx(formatVnd(toVnd(amount, currency, rateX10000)));
  } catch {
    return null;
  }
}

/** "1 USD = 26.000đ", or null for VND / no rate. */
export function rateLine(currency: Cur, rateX10000: number | null | undefined): string | null {
  if (currency.code === "VND" || !rateX10000 || rateX10000 <= 0) return null;
  return vi.fx.rate(currency.code, formatExchangeRate(rateX10000));
}

/** Amount without the currency code: 26000 USD cents → "260,00". */
export function formatMinor(amount: number, currency: Cur): string {
  const abs = Math.abs(amount);
  const factor = 10 ** currency.minorDigits;
  const whole = Math.floor(abs / factor);
  const frac = abs - whole * factor;
  const wholeText = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const fracText = currency.minorDigits > 0 ? `,${String(frac).padStart(currency.minorDigits, "0")}` : "";
  return `${amount < 0 ? "-" : ""}${wholeText}${fracText}`;
}

/** Table-cell VND line "≈ 6.760.000" (no "đ"); `signed` adds "+" / "−". Null for VND or without a rate. */
export function vndLineBare(amount: number, currency: Cur, rateX10000: number | null | undefined, signed: boolean) {
  if (currency.code === "VND" || !rateX10000 || rateX10000 <= 0) return null;
  const v = toVnd(amount, currency, rateX10000);
  const digits = formatVnd(Math.abs(v)).replace(/đ$/, "");
  const sign = !signed || v === 0 ? "" : v > 0 ? "+" : "−";
  return vi.fx.approx(`${sign}${digits}`);
}
