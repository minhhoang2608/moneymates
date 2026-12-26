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

type LabelKey =
  | "amount"
  | "recipient"
  | "bank"
  | "account"
  | "message"
  | "time"
  | "txid"
  | "source"
  | "ignoredAmount"
  | "block"
  | "service"
  | "other";

const LABELS: Record<LabelKey, string[]> = {
  amount: ["so tien giao dich", "so tien chuyen", "so tien", "nguoi thu huong nhan"],
  recipient: [
    "ten nguoi nhan",
    "nguoi nhan",
    "ten tai khoan nhan",
    "ten nguoi thu huong",
    "nguoi thu huong",
    "ten thu huong",
    "chuyen den",
    "cua hang",
    "diem ban",
    "don vi thu huong",
    "nha cung cap",
    "toi",
    "den",
  ],
  bank: ["ngan hang nhan", "ngan hang thu huong", "ngan hang nguoi nhan", "ngan hang dich", "ngan hang"],
  account: ["tai khoan nhan", "so tai khoan nhan", "so tai khoan", "so the/tk", "so tk", "stk"],
  message: ["noi dung chuyen khoan", "noi dung giao dich", "noi dung", "dien giai", "loi nhan", "tin nhan", "ghi chu"],
  time: [
    "thoi gian giao dich",
    "thoi gian thuc hien",
    "thoi gian chuyen",
    "thoi gian",
    "ngay gio giao dich",
    "ngay gio",
    "ngay thuc hien",
    "ngay giao dich",
    "ngay chuyen",
  ],
  txid: ["ma giao dich", "ma gd", "so tham chieu", "ref"],
  source: [
    "tai khoan nguon",
    "tu tai khoan",
    "tai khoan chuyen",
    "nguoi chuyen",
    "tu",
    "tai khoan trich tien",
    "so tai khoan chuyen",
    "tai khoan/the",
  ],
  ignoredAmount: [
    "phi giao dich",
    "phi",
    "so du kha dung",
    "so du",
    "tong so tien",
    "tong phi",
    "phi dich vu",
    "tong tien",
    "tong",
  ],
  /** A recipient section: the account, the bank and the name follow, each on its own line or cell. */
  block: ["tai khoan thu huong", "so tai khoan thu huong"],
  /** A shop or service name; it is the recipient only when nothing else names one. */
  service: ["dich vu"],
  /** Labels whose values are never used. They must still count as labels, so they are never another label's value. */
  other: ["trang thai", "ma tra soat", "loai giao dich", "ma don hang", "danh muc", "dia chi", "thuong xu"],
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
    ["amount", "nguoi thu huong nhan"],
    ["source", "tai khoan nguon"],
    ["source", "nguoi chuyen"],
    ["source", "tu"],
    ["source", "tai khoan trich tien"],
    ["source", "so tai khoan chuyen"],
    ["source", "tai khoan/the"],
    ["ignoredAmount", "phi giao dich"],
    ["ignoredAmount", "so du kha dung"],
    ["ignoredAmount", "so du"],
    ["ignoredAmount", "phi"],
    ["ignoredAmount", "tong so tien"],
    ["ignoredAmount", "tong phi"],
    ["ignoredAmount", "phi dich vu"],
    ["ignoredAmount", "tong tien"],
    ["time", "thoi gian giao dich"],
    ["time", "thoi gian thuc hien"],
    ["time", "thoi gian chuyen"],
    ["time", "ngay thuc hien"],
    ["time", "ngay giao dich"],
    ["time", "ngay chuyen"],
    ["time", "thoi gian"],
    ["time", "ngay gio giao dich"],
    ["time", "ngay gio"],
    ["txid", "ma giao dich"],
    ["txid", "so tham chieu"],
    ["account", "tai khoan nhan"],
    ["account", "so tai khoan nhan"],
    ["account", "so tai khoan"],
    ["account", "so the/tk"],
    ["account", "so tk"],
    ["bank", "ngan hang nhan"],
    ["bank", "ngan hang thu huong"],
    ["bank", "ngan hang"],
    ["message", "noi dung chuyen khoan"],
    ["message", "noi dung giao dich"],
    ["message", "noi dung"],
    ["message", "dien giai"],
    ["message", "loi nhan"],
    ["message", "tin nhan"],
    ["message", "ghi chu"],
    ["block", "tai khoan thu huong"],
    ["block", "so tai khoan thu huong"],
    ["service", "dich vu"],
    ["other", "trang thai"],
    ["other", "ma tra soat"],
    ["other", "loai giao dich"],
    ["other", "ma don hang"],
  ] as [LabelKey, string][]
).sort((a, b) => b[1].split(" ").length - a[1].split(" ").length);

/** Source labels whose value may be followed by more lines of the same section (name, bank). */
const SECTION_LABELS = ["tai khoan trich tien"];

/** Longer source labels are followed by account digits; only the short ones ("Từ", "Tới") are guarded. */
const DIGIT_SAFE_LABELS = ["tai khoan trich tien", "so tai khoan chuyen", "tai khoan/the"];

/** Source-section labels that still describe the sender (a bare "Ngân hàng" under "Tài khoản nguồn"). */
const GENERIC_LABELS = ["ngan hang", "so tai khoan", "stk"];

type Match = { key: LabelKey; rest: string; label: string };

/** "nhan(d)" -> "nhan", "tong so tien (d)" -> "tong so tien". */
function stripParens(text: string): string {
  return text.replace(/\s*\([^)]*\)/g, "").trim();
}

function matchStrict(line: string): Match | null {
  const colon = line.indexOf(":");
  const head = stripParens(fold(colon >= 0 ? line.slice(0, colon) : line));
  for (const key of Object.keys(LABELS) as LabelKey[]) {
    if (LABELS[key].includes(head)) return { key, rest: colon >= 0 ? line.slice(colon + 1).trim() : "", label: head };
  }
  return null;
}

function matchPrefix(line: string): Match | null {
  const words = line.trim().split(/\s+/);
  for (const [key, label] of PREFIX_LABELS) {
    const n = label.split(" ").length;
    if (words.length <= n || stripParens(fold(words.slice(0, n).join(" "))) !== label) continue;
    let rest = words.slice(n);
    if (rest.length > 1 && /^\([^)]*\)$/.test(rest[0])) rest = rest.slice(1);
    const restText = rest.join(" ");
    if (matchStrict(restText)) continue;
    if ((key === "recipient" || key === "source") && !DIGIT_SAFE_LABELS.includes(label) && /\d/.test(restText))
      continue;
    // "Ngân hàng TMCP Nam A" is a bank's name, not the label "Ngân hàng" with a value.
    if (key === "bank" && (!findBankInText(restText) || /^tmcp\b/i.test(fold(restText)))) continue;
    return { key, rest: restText, label };
  }
  return null;
}

/** Returns the label key and the text after the label on the same line ("" if none). */
function matchLabel(line: string): Match | null {
  return matchStrict(line) ?? matchPrefix(line);
}

function headOf(line: string): string {
  const colon = line.indexOf(":");
  return stripParens(fold(colon >= 0 ? line.slice(0, colon) : line));
}

type Prepared = { lines: string[]; cont: boolean[] };

/**
 * Rows rebuilt as "label | value / more" become "label: value" plus continuation lines (`cont`
 * marks a line as part of the previous cell). Other input is returned unchanged.
 */
function prepare(input: string[]): Prepared {
  const lines: string[] = [];
  const cont: boolean[] = [];
  for (const line of input) {
    const cells = line.split(" | ");
    const label = cells.length > 1 ? matchStrict(cells[0]) : null;
    if (!label || label.rest) {
      lines.push(line);
      cont.push(false);
      continue;
    }
    const rest = cells.slice(1).join(" | ").trim();
    const whole = label.key === "other" || label.key === "ignoredAmount" || label.key === "time";
    const parts = whole ? [rest] : rest.split(" / ").map((p) => p.trim());
    const kept = parts.filter((p) => p.length > 0);
    lines.push(kept.length > 0 ? `${cells[0].trim()}: ${kept[0]}` : cells[0].trim());
    cont.push(false);
    for (const extra of kept.slice(1)) {
      lines.push(extra);
      cont.push(true);
    }
  }
  return { lines, cont };
}

type Analysis = {
  /** Lines that describe the sender (the "source" block); never used for the recipient, bank or account. */
  sender: boolean[];
  /** Fee and balance lines; their amounts are never the transfer amount. */
  ignored: boolean[];
  /** Lines of a recipient section ("Tài khoản thụ hưởng" and what follows it). */
  block: boolean[];
  /** The line continues the previous line's cell. */
  cont: boolean[];
  /** The wrapped second line of an id or message value ("Mã đơn hàng: AB_12" / "00000001"). Never an account. */
  wrapped: boolean[];
};

/** Labels whose values wrap onto the next line as a bare token (ids and free text). */
const WRAP_KEYS: LabelKey[] = ["txid", "message", "other"];

/** A line that can only be the tail of a wrapped value: an id-like token or lowercase continuation text. */
function looksWrapped(line: string): boolean {
  if (matchLabel(line) || isStructural(line) || findBankInText(line)) return false;
  return /^[A-Za-z0-9_\-]+$/.test(line) || /^\p{Ll}/u.test(line);
}

/** A line that is a date/time, an amount or an id on its own: the line before it is then a label for it. */
function isBareValue(line: string): boolean {
  if (extractPaidAt(line) !== null || /^\d{1,2}[/.-]\d{1,2}[/.-]\d{4}$/.test(line)) return true;
  if (extractCurrencyAmount(line) !== null || /^[+\-−]?\d{1,3}([.,]\d{3})+$/.test(line)) return true;
  return /^[A-Za-z0-9_-]{6,}$/.test(line) && /\d/.test(line);
}

/** True when line `j` is a label for the bare value on line `j + 1`, so it is not a wrapped tail. */
function labelsNextValue(lines: string[], cont: boolean[], j: number): boolean {
  const next = j + 1;
  if (next >= lines.length || cont[next] || !isBareValue(lines[next])) return false;
  if (isBareValue(lines[j]) || /^[\p{Ll}_]/u.test(lines[j])) return false;
  return true;
}

function analyse(lines: string[], cont: boolean[]): Analysis {
  const sender = lines.map(() => false);
  const ignored = lines.map(() => false);
  const block = lines.map(() => false);
  const wrapped = lines.map(() => false);
  lines.forEach((line, i) => {
    const m = matchLabel(line);
    if (!m) return;
    if (WRAP_KEYS.includes(m.key)) {
      for (let j = i + 1; j < lines.length; j++) {
        if (j === i + 1 && !m.rest) {
          if (matchLabel(lines[j])) break;
          if (m.key !== "txid" && !cont[j] && labelsNextValue(lines, cont, j)) break;
          wrapped[j] = true;
          continue;
        }
        if (!looksWrapped(lines[j])) break;
        wrapped[j] = true;
      }
    }
    if (m.key === "ignoredAmount") {
      ignored[i] = true;
      if (!m.rest && i + 1 < lines.length && !matchLabel(lines[i + 1])) ignored[i + 1] = true;
    }
    if (m.key === "block") {
      block[i] = true;
      for (let j = i + 1; j < Math.min(lines.length, i + 5); j++) {
        if (!cont[j] && (matchLabel(lines[j]) || isStructural(lines[j]))) break;
        block[j] = true;
      }
    }
    if (m.key !== "source") return;
    sender[i] = true;
    const section = SECTION_LABELS.includes(m.label);
    for (let j = i + 1; j < Math.min(lines.length, i + 7); j++) {
      if (cont[j]) {
        sender[j] = true;
        continue;
      }
      const n = matchLabel(lines[j]);
      if (n && !(GENERIC_LABELS.includes(headOf(lines[j])) && n.key !== "source")) break;
      if (!section && !n && m.rest && !sender[j - 1]) break; // inline value: only generic labels (and their values) follow
      if (!section && !n && m.rest && !matchLabel(lines[j - 1])) break;
      sender[j] = true;
    }
  });
  return { sender, ignored, block, cont, wrapped };
}

export function normaliseLines(lines: unknown): string[] {
  if (!Array.isArray(lines)) return [];
  return lines
    .filter((l): l is string => typeof l === "string")
    .map((l) => l.normalize("NFC").replace(/\s+/g, " ").trim())
    .filter((l) => l.length > 0);
}

type Values = Partial<Record<LabelKey, string[]>>;

/** The value of the label on line `i`: the text after it, else the next line; wrapped lines are joined. */
function valueOf(lines: string[], an: Analysis, i: number, m: Match): string | null {
  let value = m.rest;
  let k = i;
  if (!value) {
    const next = i + 1;
    if (next >= lines.length || matchLabel(lines[next]) || an.sender[next] || an.block[next]) return null;
    value = lines[next];
    k = next;
  }
  if (m.key !== "message" && m.key !== "txid") return value;
  let extra = 0;
  for (let j = k + 1; j < lines.length; j++) {
    const wrapped = an.cont[j];
    if (!wrapped) {
      // Only one unmarked line is a wrapped message; an id is only joined from its own cell.
      if (m.key === "txid" || extra >= 1) break;
      if (matchLabel(lines[j]) || an.sender[j] || an.block[j] || isStructural(lines[j])) break;
      if (labelsNextValue(lines, an.cont, j)) break;
    }
    const glue = m.key === "txid" || lines[j].startsWith("_") ? "" : " ";
    value = `${value}${glue}${lines[j]}`;
    if (!wrapped) extra++;
  }
  return value;
}

function labelledValues(lines: string[], an: Analysis): Values {
  const out: Values = {};
  lines.forEach((line, i) => {
    const m = matchLabel(line);
    if (!m || m.key === "source" || m.key === "ignoredAmount" || m.key === "other" || an.sender[i]) return;
    if (m.key === "block") return;
    const value = valueOf(lines, an, i, m);
    if (value) (out[m.key] ??= []).push(value);
  });
  return out;
}

type BlockPiece = { account: string | null; bank: string | null; name: string | null };

/** One line or cell of a recipient section: account digits, a bank, or an all-caps name. */
function classifyPiece(text: string): BlockPiece {
  const ba = extractBankAccount(text);
  if (ba?.accountNumber) return { account: ba.accountNumber, bank: ba.bankName, name: null };
  const words = text.split(/\s+/);
  const digits = words.find((w) => normaliseAccount(w) !== null);
  const account = digits ? normaliseAccount(digits) : null;
  const rest = words.filter((w) => w !== digits).join(" ");
  if (!rest) return { account, bank: null, name: null };
  const at = fold(rest).indexOf("ngan hang");
  if (at >= 0) {
    const name = rest.slice(0, at).trim();
    return {
      account,
      bank: findBankInText(rest.slice(at))?.shortName ?? null,
      name: isAllCapsName(name) ? name : null,
    };
  }
  const bank = findBankInText(rest);
  if (bank) return { account, bank: bank.shortName, name: null };
  return { account, bank: null, name: isAllCapsName(rest) ? rest : null };
}

function blockPieces(lines: string[], an: Analysis): BlockPiece[] {
  const out: BlockPiece[] = [];
  lines.forEach((line, i) => {
    if (!an.block[i]) return;
    const m = matchLabel(line);
    const text = m ? (m.key === "block" ? m.rest : "") : line;
    for (const cell of text.split(" | ")) if (cell.trim()) out.push(classifyPiece(cell.trim()));
  });
  return out;
}

const distinct = <T>(items: T[]): T[] => [...new Set(items)];

function labelledPass(
  lines: string[],
  an: Analysis,
): { out: Partial<ParsedReceipt>; amountConflict: boolean; recipientConflict: boolean; service: string[] } {
  const v = labelledValues(lines, an);
  const pieces = blockPieces(lines, an);
  const out: Partial<ParsedReceipt> = {};
  let amountConflict = false;
  let recipientConflict = false;
  if (v.amount) {
    const amounts = distinct(
      v.amount.map((a) => extractCurrencyAmount(a) ?? extractAmount(a)).filter((a): a is number => a !== null),
    );
    if (amounts.length === 1) out.amount = amounts[0];
    else if (amounts.length > 1) amountConflict = true;
  }
  const names = [...(v.recipient ?? []), ...pieces.map((p) => p.name).filter((n): n is string => n !== null)];
  const foldedNames = distinct(names.map((r) => fold(r).replace(/\s+/g, " ")));
  if (foldedNames.length === 1) out.recipient = names[0];
  else if (foldedNames.length > 1) recipientConflict = true;
  if (v.message) out.message = v.message[0];
  if (v.time) out.paidAt = extractPaidAt(v.time[0]);
  if (v.txid) out.transactionId = extractTransactionId(v.txid[0]);
  if (v.bank) out.bankName = findBankInText(v.bank[0])?.shortName ?? null;
  const blockBanks = distinct(pieces.map((p) => p.bank).filter((b): b is string => b !== null));
  if (out.bankName === undefined && blockBanks.length === 1) out.bankName = blockBanks[0];
  const found = [
    ...(v.account ?? []).map((a) => extractBankAccount(a) ?? { bankName: null, accountNumber: normaliseAccount(a) }),
    ...pieces.filter((p) => p.account !== null).map((p) => ({ bankName: null, accountNumber: p.account })),
  ];
  const numbers = distinct(found.map((f) => f.accountNumber).filter((n): n is string => n !== null));
  if (numbers.length === 1) {
    out.accountNumber = numbers[0];
    const named = found.find((f) => f.bankName);
    if (named?.bankName) out.bankName = named.bankName;
  }
  return { out, amountConflict, recipientConflict, service: v.service ?? [] };
}

function currencyAmountLine(lines: string[], an: Analysis): number {
  return lines.findIndex((l, i) => !an.ignored[i] && !an.sender[i] && extractCurrencyAmount(l) !== null);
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

/** A logo or footer row ("momo | Thanh toán nhanh chóng"): a bank's name and text, with no digits to pair. */
function isBrandRow(line: string): boolean {
  return line.includes(" | ") && !/\d/.test(line);
}

type AccountCandidate = { accountNumber: string; bankName: string | null; bankLine: number };

/** "<Bank> - <digits>" lines, and a bank line next to a bare account-number line (either order). */
function accountCandidates(lines: string[], an: Analysis): AccountCandidate[] {
  const out: AccountCandidate[] = [];
  lines.forEach((line, i) => {
    if (an.sender[i] || an.wrapped[i] || matchLabel(line)) return;
    const ba = extractBankAccount(line);
    if (ba?.accountNumber) {
      out.push({ accountNumber: ba.accountNumber, bankName: ba.bankName, bankLine: i });
      return;
    }
    const bank = findBankInText(line);
    if (!bank || isAccountNumberLine(line) || isBrandRow(line)) return;
    for (const j of [i + 1, i - 1]) {
      if (j < 0 || j >= lines.length || an.sender[j] || an.wrapped[j]) continue;
      const num = isAccountNumberLine(lines[j]) ? normaliseAccount(lines[j]) : null;
      if (num) out.push({ accountNumber: num, bankName: bank.shortName, bankLine: i });
    }
  });
  return out;
}

function dropNull(p: Partial<ParsedReceipt>): Partial<ParsedReceipt> {
  const out: Partial<ParsedReceipt> = {};
  for (const k of Object.keys(p) as (keyof ParsedReceipt)[]) {
    if (p[k] !== null && p[k] !== undefined) (out as Record<string, unknown>)[k] = p[k];
  }
  return out;
}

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

/** A shop or wallet payee: "THANH TOÁN QUAN CA PHE" as a headline, or an all-caps "Dịch vụ" value. */
function walletRecipient(lines: string[], an: Analysis, service: string[]): string | null {
  const names: string[] = [];
  lines.forEach((line, i) => {
    if (an.sender[i] || an.block[i]) return;
    const prefix = "thanh toan ";
    if (fold(line).startsWith(prefix) && isAllCapsName(line) && line.length > prefix.length) {
      names.push(line.slice(prefix.length).trim());
    }
  });
  for (const s of service) if (isAllCapsName(s)) names.push(s);
  const folded = distinct(names.map((n) => fold(n).replace(/\s+/g, " ")));
  return folded.length === 1 ? names[0] : null;
}

/**
 * Receipts with no labels for the payee: the name sits between the amount and the
 * "<Bank> - <account>" line, and the message follows that line.
 */
function layoutRecipient(lines: string[], an: Analysis): { recipient: string; message: string | null } | null {
  const acc = lines.findIndex((l, i) => !an.sender[i] && !an.block[i] && extractBankAccount(l) !== null);
  const a = currencyAmountLine(lines, an);
  if (acc < 0 || a < 0 || a >= acc) return null;
  const r = lines.slice(a + 1, acc).filter((l, k) => {
    const i = a + 1 + k;
    return isAllCapsName(l) && !isStructural(l) && !an.sender[i] && !an.block[i];
  });
  if (r.length !== 1) return null;
  const next = lines.findIndex(
    (l, i) => i > acc && !an.sender[i] && !isStructural(l) && extractTransactionId(l) === null,
  );
  return { recipient: r[0], message: next >= 0 ? lines[next] : null };
}

function parseGeneric(input: string[]): Partial<ParsedReceipt> {
  const { lines, cont } = prepare(input);
  const an = analyse(lines, cont);
  const { out: labelled, amountConflict, recipientConflict, service } = labelledPass(lines, an);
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
  if (out.recipient === undefined && !recipientConflict) {
    const wallet = walletRecipient(lines, an, service);
    if (wallet) out.recipient = wallet;
    else {
      const layout = layoutRecipient(lines, an);
      if (layout) {
        out.recipient = layout.recipient;
        if (out.message === undefined && layout.message) out.message = layout.message;
      }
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

/** Kept for compatibility: one rule set reads every bank, so this only delegates to it. */
export const tpbankRule: ReceiptRule = {
  id: "tpbank",
  detect: (lines) => lines.some((l) => /\btpb(?:ank)?\b/i.test(l)),
  parse: parseGeneric,
};

/**
 * Techcombank (or "TCB") named somewhere other than the receiving position, so it is the sender's
 * app. A Techcombank -> TPBank receipt must not reach the TPBank rule, whose layout is the
 * receiving app's own.
 */
function techcombankIsSender(lines: string[]): boolean {
  const an = analyse(
    lines,
    lines.map(() => false),
  );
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

/**
 * The bank or wallet that issued the receipt (the sender's app), or null when it is not certain.
 * A bank named in the sender block wins; otherwise a bank named on a line that is not a receiving
 * position (not the recipient's bank, not a label value, not message text) counts, e.g. a logo row.
 * It returns a name only when exactly one distinct bank is found. Never throws.
 */
export function findIssuer(input: string[]): string | null {
  try {
    const clean = normaliseLines(input);
    if (clean.length === 0) return null;
    const { lines, cont } = prepare(clean);
    const an = analyse(lines, cont);
    const senderBanks = distinct(
      lines.flatMap((l, i) => {
        if (!an.sender[i]) return [];
        const b = findBankInText(l);
        return b ? [b.shortName] : [];
      }),
    );
    if (senderBanks.length > 0) return senderBanks.length === 1 ? senderBanks[0] : null;
    const receiving = new Set<number>();
    accountCandidates(lines, an).forEach((c) => receiving.add(c.bankLine));
    const banks: string[] = [];
    lines.forEach((line, i) => {
      if (receiving.has(i) || an.block[i] || an.wrapped[i] || an.cont[i] || an.sender[i]) return;
      if (i > 0 && matchLabel(lines[i - 1]) && !matchLabel(lines[i - 1])?.rest) return;
      if (matchLabel(line) || extractBankAccount(line) !== null) return;
      const bank = findBankInText(line);
      if (bank) banks.push(bank.shortName);
    });
    const found = distinct(banks);
    return found.length === 1 ? found[0] : null;
  } catch {
    return null;
  }
}
