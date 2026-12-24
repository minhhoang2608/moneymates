import { findCurrency } from "../currency";
import { parseAmount } from "./parseAmount";

export type GroupAmountResult = { amount: number } | { otherCurrency: string };

type Options = { currency: string; decimals: number };

const VND_UNITS = new Set([
  "k",
  "nghìn",
  "nghin",
  "ngàn",
  "ngan",
  "tr",
  "triệu",
  "trieu",
  "củ",
  "cu",
  "tỷ",
  "ty",
  "tỉ",
  "ti",
]);

const CURRENCY_WORDS: Record<string, string> = {
  euro: "EUR",
  eur: "EUR",
  "€": "EUR",
  đô: "USD",
  do: "USD",
  usd: "USD",
  $: "USD",
  yên: "JPY",
  yen: "JPY",
  jpy: "JPY",
  "¥": "JPY",
  baht: "THB",
  bạt: "THB",
  won: "KRW",
  tệ: "CNY",
  đ: "VND",
  đồng: "VND",
  vnd: "VND",
};

const PHRASE = /(\d+(?:[.,]\d+)*)\s*([\p{L}€$¥]*)(\d+)?/gu;
const DOT_GROUPED = /^(\d{1,3}(?:\.\d{3})+)(?:,(\d+))?$/;
const DECIMAL = /^(\d+)[.,](\d+)$/;

function wordToCode(word: string): string | undefined {
  const known = CURRENCY_WORDS[word];
  if (known) return known;
  if (/^[a-z]{3}$/.test(word) && findCurrency(word.toUpperCase())) return word.toUpperCase();
  return undefined;
}

/** Reads a plain number in the group currency's minor units, on digit strings only. */
function parsePlain(num: string, decimals: number): number | null {
  let int: string;
  let frac = "";
  const grouped = DOT_GROUPED.exec(num);
  const dec = DECIMAL.exec(num);
  if (grouped) {
    int = grouped[1].replace(/\./g, "");
    frac = grouped[2] ?? "";
  } else if (dec) {
    int = dec[1];
    frac = dec[2];
  } else if (/^\d+$/.test(num)) {
    int = num;
  } else {
    return null;
  }
  const kept = frac.slice(0, decimals).padEnd(decimals, "0");
  const roundUp = frac.length > decimals && frac.charCodeAt(decimals) >= 53; // "5"
  const amount = parseInt(int + kept, 10) + (roundUp ? 1 : 0);
  return Number.isSafeInteger(amount) && amount > 0 ? amount : null;
}

/** True for a word that follows a number as its unit or currency ("k", "tr", "euro", "usd"). */
export function isAmountWord(word: string): boolean {
  const w = word.normalize("NFC").toLowerCase();
  return VND_UNITS.has(w) || wordToCode(w) !== undefined;
}

/**
 * Finds the amount in a sentence for a group with the given currency.
 * Returns `{ otherCurrency }` when the text names another currency (or uses VND
 * shorthand in a 2-decimal group), so the caller can ask the user. `null` = no amount.
 */
export function parseGroupAmount(text: string, { currency, decimals }: Options): GroupAmountResult | null {
  const s = text.normalize("NFC").toLowerCase();
  let first: number | null = null;
  for (const m of s.matchAll(PHRASE)) {
    const [, num, word, trailing] = m;
    const code = word ? wordToCode(word) : undefined;
    if (code && code !== currency) return { otherCurrency: code };
    let amount: number | null;
    if (VND_UNITS.has(word)) {
      if (decimals > 0) return { otherCurrency: "VND" };
      const r = parseAmount(`${num}${word}${trailing ?? ""}`);
      amount = r.ok ? r.vnd : null;
    } else if (currency === "VND") {
      const r = parseAmount(num);
      amount = r.ok ? r.vnd : null;
    } else {
      amount = parsePlain(num, decimals);
    }
    if (first === null && amount !== null) first = amount;
  }
  return first === null ? null : { amount: first };
}
