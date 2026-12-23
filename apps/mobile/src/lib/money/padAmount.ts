import { parseAmount } from "./parseAmount";

export type PadInterpretation = {
  /** Integer VND, or null when the text is empty or invalid. */
  vnd: number | null;
  /** Quick-pick amounts (×1.000, ×10.000, ×100.000) offered only for short plain digits. */
  suggestions: number[];
};

const EMPTY: PadInterpretation = { vnd: null, suggestions: [] };

/**
 * Reads what the user typed on the amount pad. 1–3 plain digits mean thousands ("200" → 200.000đ) with
 * ×10 and ×100 alternatives; longer digit strings are taken literally; shorthand ("50k", "1tr2") goes
 * through `parseAmount`. Integer VND only.
 */
export function interpretPadInput(text: string): PadInterpretation {
  const s = text.trim();
  if (!s) return EMPTY;
  if (/^\d{1,3}$/.test(s)) {
    const n = Number(s);
    if (n <= 0) return EMPTY;
    return { vnd: n * 1_000, suggestions: [n * 1_000, n * 10_000, n * 100_000] };
  }
  if (/^\d+$/.test(s)) {
    const n = Number(s);
    return Number.isSafeInteger(n) && n > 0 ? { vnd: n, suggestions: [] } : EMPTY;
  }
  const p = parseAmount(s);
  return p.ok ? { vnd: p.vnd, suggestions: [] } : EMPTY;
}
