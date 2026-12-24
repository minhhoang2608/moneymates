import { normalizeSearch } from "../target/normalize";
import { BUILT_IN_CURRENCIES, type Currency } from "./catalog";

function rank(c: Currency, q: string): number {
  const code = c.code.toLowerCase();
  if (code === q) return 0;
  if (code.startsWith(q)) return 1;
  const name = normalizeSearch(c.nameVi);
  const words = name.split(/\s+/);
  if (words.includes(q)) return 2;
  if (words.some((w) => w.startsWith(q))) return 3;
  if (name.includes(q)) return 4;
  return -1;
}

/** Matches code or Vietnamese name, ignoring case and diacritics. Empty query → whole list. */
export function searchCurrencies(query: string, list: readonly Currency[] = BUILT_IN_CURRENCIES): Currency[] {
  const q = normalizeSearch(query);
  if (q === "") return [...list];
  return list
    .map((c, i) => ({ c, i, r: rank(c, q) }))
    .filter((x) => x.r >= 0)
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .map((x) => x.c);
}
