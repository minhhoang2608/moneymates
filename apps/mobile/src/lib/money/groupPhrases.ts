import { isAmountWord, parseGroupAmount } from "./parseGroupAmount";

/** An amount found in spoken or typed tokens of a non-VND group: minor units, or a named other currency. */
export type GroupAmountPhrase = { start: number; len: number; amount: number; other: string | null };

/** Words that make the number before them a count, not money ("2 người"). */
const COUNTERS = new Set(["nguoi", "ban", "phan", "suat", "do", "mon", "cai", "ly", "chai", "dem", "ngay", "phong"]);

const strip = (t: string) => t.replace(/[.,;!?]+$/, "");
const plain = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "d").toLowerCase();

/**
 * Finds the amounts in tokens for a group whose currency is not VND. A number with no unit is in the
 * group currency; "k"/"tr" or another currency word gives `other` (the caller asks the user).
 */
export function findGroupAmounts(
  tokens: readonly string[],
  currency: { code: string; minorDigits: number },
): GroupAmountPhrase[] {
  const opts = { currency: currency.code, decimals: currency.minorDigits };
  const found: GroupAmountPhrase[] = [];
  for (let i = 0; i < tokens.length;) {
    const first = strip(tokens[i]);
    if (!/^\d/.test(first)) {
      i++;
      continue;
    }
    const next = i + 1 < tokens.length ? strip(tokens[i + 1]) : "";
    const withUnit = next !== "" && isAmountWord(next);
    if (!withUnit && COUNTERS.has(plain(next))) {
      i++;
      continue;
    }
    const len = withUnit ? 2 : 1;
    const r = parseGroupAmount(
      tokens
        .slice(i, i + len)
        .map(strip)
        .join(" "),
      opts,
    );
    if (r) {
      found.push(
        "otherCurrency" in r
          ? { start: i, len, amount: 0, other: r.otherCurrency }
          : { start: i, len, amount: r.amount, other: null },
      );
      i += len;
    } else i++;
  }
  return found;
}
