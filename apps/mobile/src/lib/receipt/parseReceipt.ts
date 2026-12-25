import { EMPTY_RECEIPT, genericRule, normaliseLines } from "./rules";
import type { ParsedReceipt } from "./rules";

export type { ParsedReceipt } from "./rules";
export { findIssuer } from "./rules";

/**
 * Parses recognised receipt text lines with one label-based rule set that works for every bank
 * and wallet; it never looks at the bank's name to choose a layout. Never throws: unreadable
 * input yields all-null fields.
 */
export function parseReceipt(lines: string[]): ParsedReceipt {
  try {
    const clean = normaliseLines(lines);
    if (clean.length === 0) return { ...EMPTY_RECEIPT };
    return { ...EMPTY_RECEIPT, ...genericRule.parse(clean) };
  } catch {
    return { ...EMPTY_RECEIPT };
  }
}
