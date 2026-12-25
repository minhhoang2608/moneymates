import { parseAmount } from "../money";
import { findBankInText } from "./bankNames";

/** Lowercase, diacritic-free form used for label matching. */
export function fold(text: string): string {
  return text.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase();
}

const CURRENCY = /vn[dđ]|[đ₫]/g;

/** "55.000 VND", "55,000đ", "-1.250.000" -> integer VND, or null. Never returns a float. */
export function extractAmount(text: string): number | null {
  const cleaned = text
    .normalize("NFC")
    .toLowerCase()
    .replace(CURRENCY, "")
    .replace(/(?<=\d)\s?d$/, "")
    .replace(/[+\-−–]/g, "")
    .replace(/\s+/g, "");
  if (!cleaned) return null;
  const result = parseAmount(cleaned);
  return result.ok ? result.vnd : null;
}

const CURRENCY_AFTER = /(\d[\d.,\s]*\d|\d)\s*(?:vn[dđ]|[đ₫])/i;
// Text recognition can lose the stroke of "đ". A bare "d" counts only right after a number that does not
// start inside a word or an id, with nothing alphanumeric after it ("-50.000d", not "0a0b0d" or "100d0").
const CURRENCY_AFTER_D = /(?<![\p{L}\d_])(\d{1,3}(?:[.,]\d{3})+|\d+)\s?d(?![\p{L}\d_])/u;
const CURRENCY_BEFORE = /(?:vn[dđ]|[đ₫])\s*(\d[\d.,\s]*\d|\d)/i;

/**
 * An amount written with its currency, before or after the number and with an optional sign:
 * "VND 10,000", "10.000 VND", "10.000đ", "-10,000 VND", "+ 10.000 ₫". Integer đồng or null.
 */
export function extractCurrencyAmount(line: string): number | null {
  const m = CURRENCY_AFTER.exec(line) ?? CURRENCY_BEFORE.exec(line) ?? CURRENCY_AFTER_D.exec(line);
  return m ? extractAmount(m[1]) : null;
}

/** A line that is only an account number: 6-19 digits, spaces or dots allowed. "****1234" is rejected. */
export function isAccountNumberLine(line: string): boolean {
  const t = line.trim();
  if (/^\d{1,3}(\.\d{3})+$/.test(t)) return false; // "1.250.000" is an amount
  return /^\d[\d .]*\d$/.test(t) && normaliseAccount(t) !== null;
}

/** Digits only, 6-19 digits, else null. */
export function normaliseAccount(text: string): string | null {
  const digits = text.replace(/[\s.\-]/g, "");
  if (!/^\d{6,19}$/.test(digits)) return null;
  return digits;
}

const BANK_ACCOUNT = /^(.*?)\s*[-–·•|]\s*(\d[\d ]{4,})$/u;

/** "<Bank> - <digits>" -> bank short name (null when unknown) and account number. */
export function extractBankAccount(line: string): { bankName: string | null; accountNumber: string | null } | null {
  const m = BANK_ACCOUNT.exec(line.trim());
  if (!m) return null;
  const accountNumber = normaliseAccount(m[2]);
  if (!accountNumber) return null;
  const bank = m[1].trim() ? findBankInText(m[1].trim()) : undefined;
  return { bankName: bank ? bank.shortName : null, accountNumber };
}

// The time and the date may be separated by spaces, "-", "–" or a printed "|".
const TIME_FIRST = /(\d{1,2}):(\d{2})(?::(\d{2}))?[\s\-|–]+(\d{1,2})\/(\d{1,2})\/(\d{4})/;
const DATE_FIRST = /(\d{1,2})\/(\d{1,2})\/(\d{4})[\s\-|–]+(\d{1,2}):(\d{2})(?::(\d{2}))?/;

/**
 * Receipts show Vietnam local time (UTC+7); the result is an ISO UTC string.
 * Invalid dates return null.
 */
export function extractPaidAt(text: string): string | null {
  let parts: number[] | null = null;
  const a = TIME_FIRST.exec(text);
  if (a) {
    parts = [a[6], a[5], a[4], a[1], a[2], a[3] ?? "0"].map(Number);
  } else {
    const b = DATE_FIRST.exec(text);
    if (b) parts = [b[3], b[2], b[1], b[4], b[5], b[6] ?? "0"].map(Number);
  }
  if (!parts) return null;
  const [y, mo, d, h, mi, s] = parts;
  if (h > 23 || mi > 59 || s > 59) return null;
  const date = new Date(Date.UTC(y, mo - 1, d, h - 7, mi, s));
  const local = new Date(Date.UTC(y, mo - 1, d));
  if (local.getUTCMonth() !== mo - 1 || local.getUTCDate() !== d) return null;
  return date.toISOString();
}

const TX_LABEL = /(?:ma giao dich|ma gd|so tham chieu|ref)\s*[:.]?\s*([a-z0-9_]{6,})/i;
const TX_TOKEN = /\bFT[0-9A-Z]{8,}\b/;

export function extractTransactionId(text: string): string | null {
  const folded = fold(text);
  const m = TX_LABEL.exec(folded);
  if (m) {
    // Keep the original casing of the matched token.
    const idx = folded.indexOf(m[1], m.index);
    return text.slice(idx, idx + m[1].length);
  }
  const bare = text.trim();
  if (/^[A-Za-z0-9]{6,}$/.test(bare) && /\d/.test(bare)) return bare;
  const t = TX_TOKEN.exec(text);
  return t ? t[0] : null;
}
