import { findBankInText } from "./bankNames";
import {
  extractAmount,
  extractCurrencyAmount,
  isAccountNumberLine,
  extractBankAccount,
  extractPaidAt,
  extractTransactionId,
  fold,
  normaliseAccount,
} from "./fields";

export type ParsedReceipt = {
  amount: number | null;
  recipient: string | null;
  bankName: string | null;
  accountNumber: string | null;
  message: string | null;
  paidAt: string | null;
  transactionId: string | null;
};

export type ReceiptRule = {
  id: string;
  detect: (lines: string[]) => boolean;
  parse: (lines: string[]) => Partial<ParsedReceipt>;
};

export const EMPTY_RECEIPT: ParsedReceipt = {
  amount: null,
  recipient: null,
  bankName: null,
  accountNumber: null,
  message: null,
  paidAt: null,
  transactionId: null,
};

type LabelKey = "amount" | "recipient" | "bank" | "account" | "message" | "time" | "txid" | "source" | "ignoredAmount";

const LABELS: Record<LabelKey, string[]> = {
  amount: ["so tien giao dich", "so tien chuyen", "so tien"],
  recipient: [
    "ten nguoi nhan",
    "nguoi nhan",
    "ten tai khoan nhan",
    "ten nguoi thu huong",
    "nguoi thu huong",
    "ten thu huong",
    "chuyen den",
    "toi",
    "den",
  ],
  bank: ["ngan hang nhan", "ngan hang thu huong", "ngan hang nguoi nhan", "ngan hang dich", "ngan hang"],
  account: [
    "tai khoan nhan",
    "so tai khoan nhan",
    "tai khoan thu huong",
    "so tai khoan thu huong",
    "so tai khoan",
    "stk",
  ],
  message: ["noi dung chuyen khoan", "noi dung", "loi nhan"],
  time: ["thoi gian giao dich", "thoi gian", "ngay gio giao dich", "ngay gio"],
  txid: ["ma giao dich", "ma gd", "so tham chieu", "ref"],
  source: ["tai khoan nguon", "tu tai khoan", "tai khoan chuyen", "nguoi chuyen", "tu"],
  ignoredAmount: ["phi giao dich", "phi", "so du kha dung", "so du"],
};

/** Labels that may be followed by their value on the same line without a colon ("Tới NGUYEN VAN A"). */
const PREFIX_LABELS: [LabelKey, string][] = (
  [
    ["recipient", "chuyen den"],
    ["recipient", "ten nguoi nhan"],
    ["recipient", "nguoi nhan"],
    ["recipient", "nguoi thu huong"],
    ["recipient", "toi"],
    ["recipient", "den"],
    ["amount", "so tien giao dich"],
    ["amount", "so tien chuyen"],
    ["amount", "so tien"],
    ["source", "tai khoan nguon"],
    ["source", "nguoi chuyen"],
    ["source", "tu"],
    ["ignoredAmount", "phi giao dich"],
    ["ignoredAmount", "so du kha dung"],
    ["ignoredAmount", "so du"],
    ["ignoredAmount", "phi"],
  ] as [LabelKey, string][]
).sort((a, b) => b[1].split(" ").length - a[1].split(" ").length);

/** Source-section labels that still describe the sender (a bare "Ngân hàng" under "Tài khoản nguồn"). */
const GENERIC_LABELS = ["ngan hang", "so tai khoan", "stk"];

type Match = { key: LabelKey; rest: string };

function matchStrict(line: string): Match | null {
  const colon = line.indexOf(":");
  const head = fold(colon >= 0 ? line.slice(0, colon) : line).trim();
  for (const key of Object.keys(LABELS) as LabelKey[]) {
    if (LABELS[key].includes(head)) return { key, rest: colon >= 0 ? line.slice(colon + 1).trim() : "" };
  }
  return null;
}

function matchPrefix(line: string): Match | null {
  const words = line.trim().split(/\s+/);
  for (const [key, label] of PREFIX_LABELS) {
    const n = label.split(" ").length;
    if (words.length <= n || fold(words.slice(0, n).join(" ")) !== label) continue;
    const rest = words.slice(n).join(" ");
    if (matchStrict(rest)) continue;
    if ((key === "recipient" || key === "source") && /\d/.test(rest)) continue;
    return { key, rest };
  }
  return null;
}

/** Returns the label key and the text after the label on the same line ("" if none). */
function matchLabel(line: string): Match | null {
  return matchStrict(line) ?? matchPrefix(line);
}

function headOf(line: string): string {
  const colon = line.indexOf(":");
  return fold(colon >= 0 ? line.slice(0, colon) : line).trim();
}

type Analysis = {
  /** Lines that describe the sender (the "source" block); never used for the recipient, bank or account. */
  sender: boolean[];
  /** Fee and balance lines; their amounts are never the transfer amount. */
  ignored: boolean[];
};

function analyse(lines: string[]): Analysis {
  const sender = lines.map(() => false);
  const ignored = lines.map(() => false);
  lines.forEach((line, i) => {
    const m = matchLabel(line);
    if (!m) return;
    if (m.key === "ignoredAmount") {
      ignored[i] = true;
      if (!m.rest && i + 1 < lines.length && !matchLabel(lines[i + 1])) ignored[i + 1] = true;
    }
    if (m.key !== "source") return;
    sender[i] = true;
    for (let j = i + 1; j < Math.min(lines.length, i + 7); j++) {
      const n = matchLabel(lines[j]);
      if (n && !(GENERIC_LABELS.includes(headOf(lines[j])) && n.key !== "source")) break;
      if (!n && m.rest && !sender[j - 1]) break; // inline value: only generic labels (and their values) follow
      if (!n && m.rest && !matchLabel(lines[j - 1])) break;
      sender[j] = true;
    }
  });
  return { sender, ignored };
}

export function normaliseLines(lines: unknown): string[] {
  if (!Array.isArray(lines)) return [];
  return lines
    .filter((l): l is string => typeof l === "string")
    .map((l) => l.normalize("NFC").replace(/\s+/g, " ").trim())
    .filter((l) => l.length > 0);
}

function labelledValues(lines: string[], an: Analysis): Partial<Record<LabelKey, string[]>> {
  const out: Partial<Record<LabelKey, string[]>> = {};
  lines.forEach((line, i) => {
    const m = matchLabel(line);
    if (!m || m.key === "source" || m.key === "ignoredAmount" || an.sender[i]) return;
    let value = m.rest;
    if (!value && i + 1 < lines.length && !matchLabel(lines[i + 1]) && !an.sender[i + 1]) value = lines[i + 1];
    if (value) (out[m.key] ??= []).push(value);
  });
  return out;
}

const distinct = <T>(items: T[]): T[] => [...new Set(items)];

function labelledPass(lines: string[], an: Analysis): { out: Partial<ParsedReceipt>; amountConflict: boolean } {
  const v = labelledValues(lines, an);
  const out: Partial<ParsedReceipt> = {};
  let amountConflict = false;
  if (v.amount) {
    const amounts = distinct(
      v.amount.map((a) => extractCurrencyAmount(a) ?? extractAmount(a)).filter((a): a is number => a !== null),
    );
    if (amounts.length === 1) out.amount = amounts[0];
    else if (amounts.length > 1) amountConflict = true;
  }
  if (v.recipient) {
    const names = distinct(v.recipient.map((r) => fold(r).replace(/\s+/g, " ")));
    if (names.length === 1) out.recipient = v.recipient[0];
  }
  if (v.message) out.message = v.message[0];
  if (v.time) out.paidAt = extractPaidAt(v.time[0]);
  if (v.txid) out.transactionId = extractTransactionId(v.txid[0]);
  if (v.bank) out.bankName = findBankInText(v.bank[0])?.shortName ?? null;
  if (v.account) {
    const found = v.account.map((a) => {
      const ba = extractBankAccount(a);
      return ba ?? { bankName: null, accountNumber: normaliseAccount(a) };
    });
    const numbers = distinct(found.map((f) => f.accountNumber).filter((n): n is string => n !== null));
    if (numbers.length === 1) {
      out.accountNumber = numbers[0];
      const named = found.find((f) => f.bankName);
      if (named?.bankName) out.bankName = named.bankName;
    }
  }
  return { out, amountConflict };
}

function currencyAmountLine(lines: string[]): number {
  return lines.findIndex((l) => extractCurrencyAmount(l) !== null);
}

function amountFromLine(line: string): number | null {
  return extractCurrencyAmount(line);
}

/** The transfer amount when exactly one distinct amount is left after dropping fee and balance lines. */
function unlabelledAmount(lines: string[], an: Analysis): number | null {
  const found = new Set<number>();
  lines.forEach((line, i) => {
    if (an.ignored[i] || an.sender[i]) return;
    const a = extractCurrencyAmount(line);
    if (a !== null && a > 0) found.add(a);
  });
  return found.size === 1 ? [...found][0] : null;
}

type AccountCandidate = { accountNumber: string; bankName: string | null; bankLine: number };

/** "<Bank> - <digits>" lines, and a bank line next to a bare account-number line (either order). */
function accountCandidates(lines: string[], an: Analysis): AccountCandidate[] {
  const out: AccountCandidate[] = [];
  lines.forEach((line, i) => {
    if (an.sender[i] || matchLabel(line)) return;
    const ba = extractBankAccount(line);
    if (ba?.accountNumber) {
      out.push({ accountNumber: ba.accountNumber, bankName: ba.bankName, bankLine: i });
      return;
    }
    const bank = findBankInText(line);
    if (!bank || isAccountNumberLine(line)) return;
    for (const j of [i + 1, i - 1]) {
      if (j < 0 || j >= lines.length || an.sender[j]) continue;
      const num = isAccountNumberLine(lines[j]) ? normaliseAccount(lines[j]) : null;
      if (num) out.push({ accountNumber: num, bankName: bank.shortName, bankLine: i });
    }
  });
  return out;
}

function bankAccountLine(lines: string[], bank?: string): number {
  return lines.findIndex((l) => {
    const ba = extractBankAccount(l);
    return ba !== null && (bank === undefined || ba.bankName === bank);
  });
}

function dropNull(p: Partial<ParsedReceipt>): Partial<ParsedReceipt> {
  const out: Partial<ParsedReceipt> = {};
  for (const k of Object.keys(p) as (keyof ParsedReceipt)[]) {
    if (p[k] !== null && p[k] !== undefined) (out as Record<string, unknown>)[k] = p[k];
  }
  return out;
}

function parseGeneric(lines: string[]): Partial<ParsedReceipt> {
  const an = analyse(lines);
  const { out: labelled, amountConflict } = labelledPass(lines, an);
  const out: Partial<ParsedReceipt> = dropNull(labelled);
  if (out.amount === undefined && !amountConflict) {
    const a = unlabelledAmount(lines, an);
    if (a !== null) out.amount = a;
  }
  if (out.accountNumber === undefined) {
    const candidates = accountCandidates(lines, an);
    if (distinct(candidates.map((c) => c.accountNumber)).length === 1) {
      out.accountNumber = candidates[0].accountNumber;
      if (out.bankName === undefined && candidates[0].bankName) out.bankName = candidates[0].bankName;
    }
  }
  if (out.paidAt === undefined) {
    for (const l of lines) {
      const t = extractPaidAt(l);
      if (t) {
        out.paidAt = t;
        break;
      }
    }
  }
  if (out.transactionId === undefined) {
    for (const l of lines) {
      const t = /\bFT[0-9A-Z]{8,}\b/.exec(l);
      if (t) {
        out.transactionId = t[0];
        break;
      }
    }
  }
  return dropNull(out);
}

export const genericRule: ReceiptRule = {
  id: "generic",
  detect: () => true,
  parse: parseGeneric,
};

function isAllCapsName(line: string): boolean {
  return /\p{L}/u.test(line) && !/\d/.test(line) && line === line.toUpperCase() && line.length >= 2;
}

function isStructural(line: string): boolean {
  return (
    matchLabel(line) !== null ||
    extractPaidAt(line) !== null ||
    extractBankAccount(line) !== null ||
    amountFromLine(line) !== null
  );
}

export const tpbankRule: ReceiptRule = {
  id: "tpbank",
  detect: (lines) => lines.some((l) => /\btpb(?:ank)?\b/i.test(l)),
  parse(lines) {
    const out: Partial<ParsedReceipt> = dropNull(labelledPass(lines, analyse(lines)).out);
    const a = currencyAmountLine(lines);
    if (out.amount === undefined) out.amount = unlabelledAmount(lines, analyse(lines)) ?? undefined;

    const acc = bankAccountLine(lines, "TPBank");
    if (acc >= 0) {
      const ba = extractBankAccount(lines[acc]);
      if (ba) {
        if (out.bankName === undefined) out.bankName = "TPBank";
        if (out.accountNumber === undefined) out.accountNumber = ba.accountNumber ?? undefined;
      }
      if (out.recipient === undefined && a >= 0 && a < acc) {
        const r = lines.slice(a + 1, acc).filter((l) => isAllCapsName(l) && !isStructural(l));
        if (r.length === 1) out.recipient = r[0];
      }
      if (out.message === undefined) {
        const next = lines.slice(acc + 1).find((l) => !isStructural(l) && extractTransactionId(l) === null);
        if (next) out.message = next;
      }
    }
    return dropNull(out);
  },
};

/**
 * Techcombank (or "TCB") named somewhere other than the receiving position, so it is the sender's
 * app. A Techcombank -> TPBank receipt must not reach the TPBank rule, whose layout is the
 * receiving app's own.
 */
function techcombankIsSender(lines: string[]): boolean {
  const an = analyse(lines);
  const receiving = new Set<number>();
  accountCandidates(lines, an).forEach((c) => receiving.add(c.bankLine));
  lines.forEach((line, i) => {
    const m = matchLabel(line);
    if (m?.key === "bank" && !an.sender[i]) receiving.add(m.rest ? i : i + 1);
  });
  return lines.some((l, i) => findBankInText(l)?.code === "TCB" && !receiving.has(i));
}

export const techcombankRule: ReceiptRule = {
  id: "techcombank",
  detect: techcombankIsSender,
  parse: parseGeneric,
};

export const RECEIPT_RULES: ReceiptRule[] = [techcombankRule, tpbankRule];
