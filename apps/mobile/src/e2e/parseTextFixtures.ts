import { ApiError } from "@/api/errors";
import { findGroupAmounts } from "@/lib/money";

import { registerE2eApiFixture } from "./apiAdapter";
import { isE2E } from "./isE2E";

/**
 * The mock side of the `currency`/`decimals` contract of `/ai/parse-text` and `/ai/mate` (#902): a body with
 * `currency` gets minor units of that currency, or `other_currency` when the text names another one.
 * Null when the body has no currency (VND) or the text holds no single amount.
 */
export function currencyAnswer(body: unknown): { amount: number | null; other_currency: string | null } | null {
  const b = (body ?? {}) as { currency?: unknown; decimals?: unknown; text?: unknown; sentence?: unknown };
  if (typeof b.currency !== "string") return null;
  const text = String(b.text ?? b.sentence ?? "");
  const found = findGroupAmounts(text.split(/\s+/).filter(Boolean), {
    code: b.currency,
    minorDigits: typeof b.decimals === "number" ? b.decimals : 2,
  });
  if (found.length !== 1) return null;
  const [a] = found;
  return a.other ? { amount: null, other_currency: a.other } : { amount: a.amount, other_currency: null };
}

/** E2E mode: `/ai/parse-text` answers a group-currency body through `currencyAnswer`; a VND body fails as before. */
export function registerE2eParseTextFixtures(): void {
  if (!isE2E()) return;
  registerE2eApiFixture("POST", "/ai/parse-text", (body: unknown) => {
    const c = currencyAnswer(body);
    if (!c) throw new ApiError("network");
    const { currency } = body as { currency: string };
    return { amount: c.amount, currency, other_currency: c.other_currency, note: null, category: null, payer: null };
  });
}
