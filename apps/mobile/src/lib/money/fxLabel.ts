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
