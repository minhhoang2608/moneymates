import { parseAmount } from "../money";

/**
 * Reads the partial-payment field: "300.000đ", "300000" or "300k". Zero and negative input keep their value so the
 * caller can say why they are rejected; `null` means it is not an amount.
 */
export function parsePaymentInput(text: string): number | null {
  const s = text.trim().replace(/\s*[đ₫]$/i, "");
  if (/^[-−]\s*\d/.test(s)) return -1;
  if (/^0[0.,]*$/.test(s)) return 0;
  const parsed = parseAmount(s);
  return parsed.ok ? parsed.vnd : null;
}
