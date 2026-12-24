export type ParseMoneyInputResult = { ok: true; minor: number } | { ok: false };

const INT_PART = /^(\d+|\d{1,3}(\.\d{3})+)$/;

/** Parses typed text ("12,50", "1.234,56") into integer minor units. Plain numbers only, no "k"/"tr". */
export function parseMoneyInput(text: string, minorDigits: number): ParseMoneyInputResult {
  const parts = text.trim().split(",");
  if (parts.length > 2) return { ok: false };
  const [intText, fracText = ""] = parts;
  if (!INT_PART.test(intText)) return { ok: false };
  if (parts.length === 2 && !/^\d+$/.test(fracText)) return { ok: false };
  if (fracText.length > minorDigits) return { ok: false };
  const digits = intText.replace(/\./g, "") + fracText.padEnd(minorDigits, "0");
  const minor = parseInt(digits, 10);
  if (!Number.isSafeInteger(minor) || minor <= 0) return { ok: false };
  return { ok: true, minor };
}
