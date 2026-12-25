import { suggestCategory } from "../category";
import { findGroupAmounts, groupCurrencyQuestion, interpretPadInput, parseAmount } from "../money";
import { hasNumberWord, normalizeToken, parseNumberWords } from "../voice/numberWords";
import { cleanExpenseName, spendWordsBeside } from "../expenseName";
import { parseDayWords } from "./dayWords";
import { findBareMentions, findGroupPhrase } from "./groupDetect";
import type { MateGroup, MateMember } from "./groupDetect";
import {
  NO_GROUP_REPLY,
  CREATE_GROUP_ACTION,
  OTHER_GROUP_LABEL,
  addMemberLabel,
  ambiguousGroupReply,
  createGroupLabel,
  needsAmountReply,
  needsPayerReply,
  SPLIT_FORM_REPLY,
  switchedReply,
  unknownGroupReply,
} from "./replies";

export type MateCategory = { id: string; name: string; type: string };
export type MateCtx = {
  groups: readonly MateGroup[];
  currentGroupId: string | null;
  categories: readonly MateCategory[];
  now: Date;
};

export type MateDraft = {
  groupId: string;
  name: string;
  amount: number;
  /** The group currency; `amount` is in its minor units. */
  currency: string;
  payerId: string;
  split: { mode: "equal"; memberIds: string[] };
  categoryId: string | null;
  date: string;
  groupSwitched: boolean;
};

export type MatePartial = Omit<MateDraft, "amount" | "payerId"> & { amount: number | null; payerId: string | null };

export type MateResult =
  | { kind: "ready"; draft: MateDraft; reply: string | null }
  | { kind: "needs_amount"; partial: MatePartial; reply: string }
  /** The sentence names another currency than the group's: ask for the amount in `currency`, keep the rest. */
  | { kind: "needs_currency"; groupId: string; sentence: string; otherCurrency: string; reply: string }
  | ({ kind: "needs_payer"; partial: MatePartial } & PayerQuestion)
  | { kind: "ambiguous_group"; options: MateGroup[]; reply: string }
  | { kind: "unknown_group"; mentioned: string; reply: string; createLabel: string; otherLabel: string }
  | { kind: "no_group"; reply: string; actionLabel: string }
  | { kind: "needs_form"; groupId: string; reply: string }
  | { kind: "needs_ai"; hints: MateHints };

/** "Nhóm này chưa có <name>. Ai là người trả?" with the members to choose from. */
export type PayerQuestion = { name: string; options: MateMember[]; addLabel: string; reply: string };

/** What the rules did find in a sentence they could not finish. The group is always resolved on the device. */
export type MateHints = {
  groupId: string;
  /** The sentence without the "Trip X," prefix. */
  sentence: string;
  /** The user's own words without payer, amounts and day words; may be empty. */
  name: string;
  /** Tôi or the single member the payer words match. */
  payerId: string | null;
  /** A named payer who is no member, or fits several: the user has to choose. Null when nobody is named. */
  payerQuestion: PayerQuestion | null;
  /** Set only when the sentence has a day word. */
  date: string | null;
  /** The members the sentence names as sharing; null when it names nobody (everyone shares). */
  shareIds?: string[] | null;
};

const PAY_VERBS = new Set(["tra", "chi", "bao"]);
const SELF_WORDS = new Set(["toi", "minh"]);
const MAX_NAME_TOKENS = 4;

type Phrase = { start: number; len: number; vnd: number; other?: string | null };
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

const foreignOf = (group: MateGroup) => (group.currency && group.currency.code !== "VND" ? group.currency : null);

/** Amounts of a sentence in the group's currency: minor units, or the other currency a phrase names. */
function findAmountsIn(group: MateGroup, tokens: string[], shadow: string[]): Phrase[] {
  const foreign = foreignOf(group);
  if (!foreign) return findAmounts(tokens, shadow);
  return findGroupAmounts(tokens, foreign).map((a) => ({ start: a.start, len: a.len, vnd: a.amount, other: a.other }));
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

/** True when the sentence holds at least one amount of money. */
export function hasAmount(text: string): boolean {
  const tokens = text.normalize("NFC").trim().split(/\s+/).filter(Boolean);
  return findAmounts(tokens, tokens.map(normalizeToken)).length > 0;
}

const SPEND_VERBS = new Set(["ton", "tra", "ung", "mua", "het"]);

/** True when a word of the sentence says money was spent (tốn, trả, ứng, mua, hết), with or without accents. */
export function hasSpendVerb(text: string): boolean {
  return text
    .normalize("NFC")
    .split(/\s+/)
    .some((t) => SPEND_VERBS.has(normalizeToken(t)));
}

/** Length of a trailing "mình ứng trước" / "tôi trả" clause (the payer is me), or 0. */
function selfPayerTail(shadow: string[]): number {
  const n = shadow.length;
  const end = shadow[n - 1] === "truoc" ? n - 1 : n;
  if (end - 2 >= 0 && SELF_WORDS.has(shadow[end - 2]) && (shadow[end - 1] === "ung" || shadow[end - 1] === "tra")) {
    return n - (end - 2);
  }
  return 0;
}

/** The members (never me) whose name holds the accent-free phrase as consecutive words. */
function membersMatching(members: readonly MateMember[], phrase: string[]): MateMember[] {
  return members.filter((m) => {
    if (m.isMe) return false;
    const parts = m.name.split(/\s+/).map(normalizeToken).filter(Boolean);
    for (let s = 0; s + phrase.length <= parts.length; s++) {
      if (phrase.every((t, k) => parts[s + k] === t)) return true;
    }
    return false;
  });
}

type Payer = { clauseLen: number; self: boolean; name: string; hits: MateMember[] };

/** "<X> trả|chi|bao" at the start: X is me, one member, no member or several members. */
function findPayer(tokens: string[], shadow: string[], members: readonly MateMember[]): Payer | null {
  let verbAt = -1;
  for (let j = 1; j <= MAX_NAME_TOKENS && j < shadow.length; j++) {
    if (PAY_VERBS.has(shadow[j])) {
      verbAt = j;
      break;
    }
  }
  if (verbAt < 0) return null;
  const phraseShadow = shadow.slice(0, verbAt);
  const name = tokens.slice(0, verbAt).join(" ");
  const clauseLen = verbAt + 1;
  if (phraseShadow.length === 1 && SELF_WORDS.has(phraseShadow[0])) return { clauseLen, self: true, name, hits: [] };

  const hitsFor = (phrase: string[]) => membersMatching(members, phrase);
  // An honorific may precede the name: try the trailing sub-phrases, longest first.
  let hits = hitsFor(phraseShadow);
  let nameStart = 0;
  for (let from = 1; hits.length === 0 && from < phraseShadow.length; from++) {
    hits = hitsFor(phraseShadow.slice(from));
    if (hits.length > 0) nameStart = from;
  }
  return { clauseLen, self: false, name: tokens.slice(nameStart, verbAt).join(" "), hits };
}

const SHARE_MARKERS = new Set(["chia", "chi", "moi"]);
const SHARE_SKIP = new Set(["cho", "deu"]);
const SHARE_FILLERS = new Set(["thoi", "nhe", "nha"]);
const GROUP_WORDS = new Set("ca nhom moi nguoi tat nhau ban cac moi nguoi".split(" "));
const SHARE_JOINERS = new Set(["va", "voi", "&"]);

type ShareClause = { start: number; len: number; ids: string[]; unresolved: string[] };

/**
 * "chia cho Bình và Chi thôi", "chỉ mình và An thôi": who shares the expense. Names resolve to me or one
 * member; the rest are returned as unresolved. Null when the sentence names nobody.
 */
function findShareClause(
  tokens: string[],
  shadow: string[],
  members: readonly MateMember[],
  amounts: Phrase[],
  from: number,
): ShareClause | null {
  const amountAt = new Set<number>();
  for (const a of amounts) for (let i = 0; i < a.len; i++) amountAt.add(a.start + i);
  const me = members.find((m) => m.isMe);
  for (let at = from; at < shadow.length; at++) {
    if (!SHARE_MARKERS.has(shadow[at])) continue;
    const bare = shadow[at] === "chi";
    let i = at + 1;
    if (shadow[at] === "chia") while (i < shadow.length && SHARE_SKIP.has(shadow[i])) i++;
    let end = i;
    while (end < shadow.length && !amountAt.has(end)) end++;
    let last = end;
    let fillers = 0;
    while (last > i && SHARE_FILLERS.has(shadow[last - 1])) {
      last--;
      fillers++;
    }
    const segments: number[][] = [[]];
    for (let k = i; k < last; k++) {
      if (SHARE_JOINERS.has(shadow[k])) {
        segments.push([]);
        continue;
      }
      segments[segments.length - 1].push(k);
      if (/,$/.test(tokens[k])) segments.push([]);
    }
    const named = segments.filter((seg) => seg.length > 0);
    if (named.length === 0) continue;
    // A bare "chi" is also the pay verb or a member's name: only "chi <a> và <b>" or "chi <a> thôi" counts.
    if (bare && named.length < 2 && !(fillers > 0 && shadow[end - 1] === "thoi")) continue;
    const ids: string[] = [];
    const unresolved: string[] = [];
    // "chia 3 người", "chia đều cả nhóm", "chia nhau": the default split among everyone, no named sharers.
    const groupWide = named.every((seg) => seg.every((k) => GROUP_WORDS.has(shadow[k]) || /^\d+$/.test(shadow[k])));
    if (groupWide) {
      if (shadow[at] !== "chia") continue;
      return { start: at, len: end - at, ids, unresolved };
    }
    for (const seg of named) {
      const phrase = seg.map((k) => shadow[k]);
      const text = seg.map((k) => strip(tokens[k])).join(" ");
      if (phrase.length === 1 && SELF_WORDS.has(phrase[0])) {
        if (me) ids.push(me.id);
        else unresolved.push(text);
        continue;
      }
      const hits = membersMatching(members, phrase);
      if (hits.length === 1) ids.push(hits[0].id);
      else unresolved.push(text);
    }
    // "mỗi người", "mới": a non-"chia" marker only counts when it names me or a member.
    if (shadow[at] !== "chia" && ids.length === 0) continue;
    return { start: at, len: end - at, ids, unresolved };
  }
  return null;
}

const ANSWER_FILLERS = new Set("het la khoang tam tong cong dong d thoi nhe nha a".split(" "));

/** What an answer to "… hết bao nhiêu vậy bạn?" holds: the amount (minor units and its words), or another currency. */
export type AmountAnswer = { amount: number; text: string } | { other: string };

/** The amount in an answer ("200k", "hết 200k", "200"; in a group currency "25", "12,5"), or null when it says more. */
export function parseAmountAnswer(text: string, group?: MateGroup): number | null {
  const a = readAmountAnswer(text, group);
  return a && "amount" in a ? a.amount : null;
}

export function readAmountAnswer(text: string, group?: MateGroup): AmountAnswer | null {
  const tokens = text.normalize("NFC").trim().split(/\s+/).filter(Boolean);
  const foreign = group ? foreignOf(group) : null;
  // Up to three digits mean thousands, as on the amount pad (VND only).
  if (!foreign && tokens.length === 1 && /^\d{1,3}$/.test(strip(tokens[0]))) {
    const { vnd } = interpretPadInput(strip(tokens[0]));
    return vnd === null ? null : { amount: vnd, text: String(vnd) };
  }
  const shadow = tokens.map(normalizeToken);
  const amounts = group ? findAmountsIn(group, tokens, shadow) : findAmounts(tokens, shadow);
  if (amounts.length !== 1) return null;
  const { start, len, vnd, other } = amounts[0];
  if (!shadow.every((t, i) => (i >= start && i < start + len) || ANSWER_FILLERS.has(t))) return null;
  return other ? { other } : { amount: vnd, text: tokens.slice(start, start + len).join(" ") };
}

/**
 * Parses a Mate sentence into an expense draft, or tells the caller what to ask next. Offline rules
 * only; pure (no I/O, `ctx.now` is injected). The name keeps the user's own wording.
 */
export function parseMateExpense(text: string, ctx: MateCtx): MateResult {
  if (ctx.groups.length === 0) return { kind: "no_group", reply: NO_GROUP_REPLY, actionLabel: CREATE_GROUP_ACTION };

  // 1. Group.
  const current = ctx.groups.find((g) => g.id === ctx.currentGroupId) ?? null;
  const phrase = findGroupPhrase(text, ctx.groups);
  let body = phrase ? phrase.rest : text;
  let group: MateGroup;
  if (phrase) {
    if (phrase.kind === "unknown") {
      return {
        kind: "unknown_group",
        mentioned: phrase.mentioned,
        reply: unknownGroupReply(phrase.mentioned),
        createLabel: createGroupLabel(phrase.mentioned),
        otherLabel: OTHER_GROUP_LABEL,
      };
    }
    if (phrase.kind === "several") {
      return { kind: "ambiguous_group", options: phrase.options, reply: ambiguousGroupReply(phrase.options) };
    }
    group = phrase.group;
  } else if (current) {
    const others = findBareMentions(
      ctx.groups.filter((g) => g.id !== current.id),
      body,
    );
    if (others.length > 0) {
      const options = [current, ...others];
      return { kind: "ambiguous_group", options, reply: ambiguousGroupReply(options) };
    }
    group = current;
  } else if (ctx.groups.length === 1) {
    group = ctx.groups[0];
  } else {
    const options = [...ctx.groups];
    return { kind: "ambiguous_group", options, reply: ambiguousGroupReply(options) };
  }
  const groupSwitched = group.id !== ctx.currentGroupId;
  body = body.normalize("NFC");

  // 2. Day words, then amount and payer on the remaining tokens.
  const allTokens = body.trim().split(/\s+/).filter(Boolean);
  const day = parseDayWords(allTokens, ctx.now);
  const tokens = allTokens.filter((_, i) => !day.consumed.has(i));
  const shadow = tokens.map(normalizeToken);

  const amounts = findAmountsIn(group, tokens, shadow);
  const payer = findPayer(tokens, shadow, group.members);
  const share = findShareClause(tokens, shadow, group.members, amounts, payer?.clauseLen ?? 1);
  if (share && share.unresolved.length > 0) {
    return { kind: "needs_form", groupId: group.id, reply: SPLIT_FORM_REPLY };
  }
  const drop = new Set<number>();
  for (let i = 0; i < (payer?.clauseLen ?? 0); i++) drop.add(i);
  if (share) {
    for (let i = 0; i < share.len; i++) drop.add(share.start + i);
    const before = shadow[share.start - 1];
    if (before === "het" || before === "ton") drop.add(share.start - 1);
  }
  for (const a of amounts) for (let i = 0; i < a.len; i++) drop.add(a.start + i);
  const tail = selfPayerTail(shadow);
  if (
    tail > 0 &&
    (amounts.length === 0 ||
      amounts[amounts.length - 1].start + amounts[amounts.length - 1].len <= shadow.length - tail)
  ) {
    for (let i = shadow.length - tail; i < shadow.length; i++) drop.add(i);
  }
  for (const i of spendWordsBeside(shadow, amounts)) drop.add(i);
  const shareIds =
    share && share.ids.length > 0 ? group.members.filter((m) => share.ids.includes(m.id)).map((m) => m.id) : null;
  const name = cleanExpenseName(tokens.filter((_, i) => !drop.has(i)).join(" "));
  const me = group.members.find((m) => m.isMe) ?? null;
  const payerQuestion: PayerQuestion | null =
    payer && !payer.self && payer.hits.length !== 1
      ? {
          name: payer.name,
          options: payer.hits.length > 1 ? payer.hits : [...group.members],
          addLabel: addMemberLabel(payer.name),
          reply: needsPayerReply(payer.name),
        }
      : null;
  const needsAi: MateResult = {
    kind: "needs_ai",
    hints: {
      groupId: group.id,
      sentence: body.trim(),
      name,
      payerId: payer?.self ? (me?.id ?? null) : payer?.hits.length === 1 ? payer.hits[0].id : null,
      payerQuestion,
      date: day.consumed.size > 0 ? day.date : null,
      shareIds: shareIds,
    },
  };
  if (amounts.length > 1 || !name) return needsAi;

  const suggested = suggestCategory(null, name);
  const categoryRow = suggested
    ? ctx.categories.find((c) => c.type === "expense" && c.name === suggested.name)
    : undefined;
  const categoryId = categoryRow?.id ?? null;
  const base = {
    groupId: group.id,
    name,
    currency: group.currency?.code ?? "VND",
    split: { mode: "equal" as const, memberIds: shareIds ?? group.members.map((m) => m.id) },
    categoryId,
    date: day.date,
    groupSwitched,
  };
  const reply = groupSwitched ? switchedReply(group.name) : null;

  // 3. Amount missing: only a sentence we recognise (a category matched) is worth asking about.
  if (amounts.length === 0) {
    // An unsure amount in words ("ăn sáng hai trăm") is for the AI, not a question.
    if (!categoryRow || hasNumberWord(tokens)) return needsAi;
    return {
      kind: "needs_amount",
      partial: {
        ...base,
        amount: null,
        payerId: payer?.self === false && payer.hits.length === 1 ? payer.hits[0].id : (me?.id ?? null),
      },
      reply: needsAmountReply(name),
    };
  }
  if (amounts[0].other) {
    // Everything but the amount stays: the answer is added to this sentence and read again.
    const keep = new Set(Array.from({ length: amounts[0].len }, (_, i) => amounts[0].start + i));
    const left = tokens.filter((_, i) => !keep.has(i));
    const dayTokens = allTokens.filter((_, i) => day.consumed.has(i));
    return {
      kind: "needs_currency",
      groupId: group.id,
      sentence: [...left, ...dayTokens].join(" "),
      otherCurrency: amounts[0].other,
      reply: groupCurrencyQuestion(group.name, group.currency?.code ?? "VND"),
    };
  }
  const amount = amounts[0].vnd;

  // 4. Payer.
  if (payerQuestion) return { kind: "needs_payer", partial: { ...base, amount, payerId: null }, ...payerQuestion };
  const payerId = payer && !payer.self ? payer.hits[0].id : (me?.id ?? null);
  if (!payerId) return needsAi;
  return { kind: "ready", draft: { ...base, amount, payerId }, reply };
}
