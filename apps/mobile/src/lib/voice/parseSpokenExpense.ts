import { suggestCategory } from "../category";
import { cleanExpenseName, spendWordsBeside } from "../expenseName";
import { capitalizeFirst } from "../mate/capitalize";
import { findGroupAmounts, parseAmount } from "../money";
import { findPayerClause } from "../payerPhrase";
import { normalizeToken, parseNumberWords } from "./numberWords";

export type SpokenMember = { id: string; name: string; isMe: boolean };
export type SpokenCategory = { id: string; name: string; type: string };
export type SpokenCurrency = { code: string; minorDigits: number };
export type SpokenParseOptions = {
  members?: readonly SpokenMember[];
  categories: readonly SpokenCategory[];
  /** The group's currency; VND (the default) keeps the VND rules. */
  currency?: SpokenCurrency;
};

export type ParsedSpokenExpense = {
  /** Minor units of `currency`. */
  amount: number | null;
  currency: string;
  /** Another currency the sentence names: the caller asks for the amount in `currency`. */
  otherCurrency: string | null;
  note: string;
  category: { id: string; name: string } | null;
  payer: { memberId: string | null; name: string; matched: boolean };
  /** True when the rules were unsure and the caller should ask the AI (or the user). */
  needsAi: boolean;
};

type Phrase = { start: number; len: number; vnd: number };

const strip = (t: string) => t.replace(/[.,;!?]+$/, "");

/** Bare digits are only an amount from 1 000 up ("2 người" is not money). */
function digitAmount(tokens: string[], i: number): { vnd: number; len: number } | null {
  const first = strip(tokens[i]);
  if (!/^\d/.test(first)) return null;
  if (i + 1 < tokens.length) {
    const r = parseAmount(`${first} ${strip(tokens[i + 1])}`);
    if (r.ok) return { vnd: r.vnd, len: 2 };
  }
  const r = parseAmount(first);
  if (!r.ok) return null;
  if (/^\d+$/.test(first) && r.vnd < 1000) return null;
  return { vnd: r.vnd, len: 1 };
}

function findAmounts(tokens: string[], shadow: string[]): Phrase[] {
  const found: Phrase[] = [];
  for (let i = 0; i < tokens.length;) {
    const d = digitAmount(tokens, i);
    if (d) {
      found.push({ start: i, len: d.len, vnd: d.vnd });
      i += d.len;
      continue;
    }
    const w = parseNumberWords(shadow.slice(i));
    if (w) {
      found.push({ start: i, len: w.consumed, vnd: w.vnd });
      i += w.consumed;
      continue;
    }
    i++;
  }
  return found;
}

type PayerResult = { payer: ParsedSpokenExpense["payer"]; start: number; clauseLen: number; ambiguous: boolean };

function findPayer(tokens: string[], shadow: string[], members: readonly SpokenMember[] | undefined): PayerResult {
  const me = members?.find((m) => m.isMe);
  const self = { memberId: me?.id ?? null, name: me?.name ?? "Tôi", matched: false };
  const none = { payer: self, start: 0, clauseLen: 0, ambiguous: false };
  if (!members) return none;
  const clause = findPayerClause(tokens, shadow, members);
  if (!clause) return none;
  const base = { start: clause.start, clauseLen: clause.len };
  // Unsure: the payer stays unmatched and the AI (or the confirm sheet) decides; never silently me.
  if (clause.unsure) return { ...base, payer: { memberId: null, name: "", matched: false }, ambiguous: true };
  if (clause.self) return { ...base, payer: self, ambiguous: false };
  if (clause.hits.length === 1) {
    const h = clause.hits[0];
    return { ...base, payer: { memberId: h.id, name: h.name, matched: true }, ambiguous: false };
  }
  return { ...base, payer: self, ambiguous: clause.hits.length > 1 };
}

/**
 * Parses a spoken (speech-to-text) expense sentence with offline rules only: amount, payer, note and
 * category. Conservative: when the amount, category or payer is unclear it sets `needsAi`. Pure, no I/O.
 */
export function parseSpokenExpense(text: string, options: SpokenParseOptions): ParsedSpokenExpense {
  const tokens = text.normalize("NFC").trim().split(/\s+/).filter(Boolean);
  const shadow = tokens.map(normalizeToken);

  const code = options.currency?.code ?? "VND";
  const foreign = options.currency && code !== "VND" ? options.currency : null;
  const amounts: (Phrase & { other?: string | null })[] = foreign
    ? findGroupAmounts(tokens, foreign).map((a) => ({ start: a.start, len: a.len, vnd: a.amount, other: a.other }))
    : findAmounts(tokens, shadow);
  const single = amounts.length === 1 ? amounts[0] : null;
  const otherCurrency = single?.other ?? null;
  const amount = single && !otherCurrency ? single.vnd : null;

  const { payer, start, clauseLen, ambiguous } = findPayer(tokens, shadow, options.members);

  const drop = new Set<number>();
  for (let i = start; i < start + clauseLen; i++) drop.add(i);
  for (const a of amounts) for (let i = 0; i < a.len; i++) drop.add(a.start + i);
  for (const i of spendWordsBeside(shadow, amounts)) drop.add(i);
  const note = capitalizeFirst(cleanExpenseName(tokens.filter((_, i) => !drop.has(i)).join(" ")));

  const suggested = note ? suggestCategory(null, note) : null;
  const row = suggested ? options.categories.find((c) => c.type === "expense" && c.name === suggested.name) : undefined;
  const category = row ? { id: row.id, name: row.name } : null;

  return {
    amount,
    currency: code,
    otherCurrency,
    note,
    category,
    payer,
    needsAi: (amount === null && !otherCurrency) || category === null || ambiguous,
  };
}
