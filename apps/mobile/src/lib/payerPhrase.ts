import { normalizeToken, parseNumberWords } from "./voice/numberWords";

/** Anything with a name; Mate and Voice members both fit. */
export type PayerMember = { id: string; name: string; isMe: boolean };

export type PayerClause = {
  /** Index of the first token of the clause ("do An trả hết" starts at "do"). */
  start: number;
  len: number;
  /** The payer is me ("mình trả", "tôi trả"). */
  self: boolean;
  /** The words the user used for the payer, as typed. */
  name: string;
  /** The members (never me) the name matches: one is the payer, none or several need a question. */
  hits: PayerMember[];
  /** A member name and a pay verb are in the sentence but the rules are not sure who paid. */
  unsure: boolean;
};

const SELF_WORDS = new Set(["toi", "minh"]);
const MAX_NAME_TOKENS = 4;
const HONORIFICS = new Set("anh chi em ban co chu bac di cau mo thim ong ba".split(" "));
const NAME_FILLERS = new Set(["da", "vua"]);
const TRAILING = new Set(["het", "roi", "truoc", "luon"]);

/** The members (never me) whose name holds the accent-free phrase as consecutive words. */
export function membersMatching(members: readonly PayerMember[], phrase: string[]): PayerMember[] {
  return members.filter((m) => {
    if (m.isMe) return false;
    const parts = m.name.split(/\s+/).map(normalizeToken).filter(Boolean);
    for (let s = 0; s + phrase.length <= parts.length; s++) {
      if (phrase.every((t, k) => parts[s + k] === t)) return true;
    }
    return false;
  });
}

/** "chi" is also "chỉ" (only): as a pay verb it needs an amount, "hết", "rồi" or the end of the sentence after it. */
function chiEndsClause(shadow: string[], v: number): boolean {
  const next = shadow[v + 1];
  if (next === undefined || next === "het" || next === "roi") return true;
  return /^\d/.test(next) || parseNumberWords(shadow.slice(v + 1)) !== null;
}

type Match = { start: number; self: boolean; hits: PayerMember[] };

/** The payer words that end right before `end`: me, or the longest run of words that names members. */
function matchBefore(shadow: string[], end: number, members: readonly PayerMember[]): Match | null {
  const selfWord = end >= 1 && SELF_WORDS.has(shadow[end - 1]);
  for (let len = Math.min(MAX_NAME_TOKENS, end); len >= 1; len--) {
    const hits = membersMatching(members, shadow.slice(end - len, end));
    if (hits.length === 0) continue;
    // "mình trả" is me even when a member is called Minh, unless "Anh Minh" / "An Minh" says otherwise.
    if (len === 1 && selfWord) {
      const before = shadow[end - 2];
      const named = before !== undefined && (HONORIFICS.has(before) || membersMatching(members, [before]).length > 0);
      if (!named) return { start: end - 1, self: true, hits: [] };
    }
    return { start: end - len, self: false, hits };
  }
  return selfWord ? { start: end - 1, self: true, hits: [] } : null;
}

const sameWho = (a: PayerClause, b: PayerClause) =>
  a.self === b.self && a.hits.length === b.hits.length && a.hits.every((h, i) => h.id === b.hits[i].id);

/**
 * The "<X> trả|chi" clause of a sentence, wherever it is: "An trả taxi 800k", "Taxi 800k An trả rồi",
 * "ăn sáng 60k do An trả". Null when the sentence names no payer (the payer is me). When a member name and
 * a pay verb are there but the rules can not tell who paid, `unsure` is true: the caller must ask, never
 * assume me. A member who only takes part ("An với mình đi taxi") is not a payer.
 */
export function findPayerClause(
  tokens: string[],
  shadow: string[],
  members: readonly PayerMember[],
): PayerClause | null {
  const clauses: PayerClause[] = [];
  let unsure = false;
  const mentioned = (to: number) => {
    for (let i = 0; i < to; i++) if (membersMatching(members, [shadow[i]]).length > 0) return true;
    return false;
  };

  for (let v = 1; v < shadow.length; v++) {
    const verb = shadow[v];
    if (verb !== "tra" && verb !== "ung" && verb !== "chi" && !(verb === "bao" && v <= MAX_NAME_TOKENS)) continue;
    // "chia cho Bình, Chi": a member named Chi after a comma is a sharer, not a pay verb.
    if (verb === "chi" && /[,;]$/.test(tokens[v - 1])) continue;
    let end = v;
    if (end >= 2 && NAME_FILLERS.has(shadow[end - 1])) end--;
    const match = matchBefore(shadow, end, members);
    const strict = verb === "tra" || verb === "ung" || (verb === "chi" && chiEndsClause(shadow, v)) || verb === "bao";
    if (!match && (!strict || verb === "chi")) continue;
    if (clauses.length > 0 && clauses[clauses.length - 1].start + clauses[clauses.length - 1].len > v) continue;

    let after = v + 1;
    while (after < shadow.length && TRAILING.has(shadow[after])) after++;

    let start: number;
    let nameFrom: number;
    let self = false;
    let hits: PayerMember[] = [];
    if (match) {
      self = match.self;
      hits = match.hits;
      nameFrom = match.start;
      start = match.start;
      if (start >= 1 && HONORIFICS.has(shadow[start - 1])) start--;
      if (start >= 1 && shadow[start - 1] === "do") start--;
    } else if (mentioned(v)) {
      // A name we do not know after a member was named: who paid is not clear.
      unsure = true;
      continue;
    } else if (v <= MAX_NAME_TOKENS && clauses.length === 0) {
      // "<unknown> trả …" at the start: the user names someone who is no member.
      start = 0;
      nameFrom = 0;
    } else {
      continue;
    }
    clauses.push({
      start,
      len: after - start,
      self,
      name: tokens.slice(nameFrom, end).join(" "),
      hits,
      unsure: false,
    });
    v = after - 1;
  }

  if (clauses.length === 0) {
    return unsure ? { start: 0, len: 0, self: false, name: "", hits: [], unsure: true } : null;
  }
  const first = clauses[0];
  const conflict = clauses.some((c) => !sameWho(c, first));
  // A member sitting within three words before a pay verb that no clause covers ("An đã kịp trả").
  const covered = new Set<number>();
  for (const c of clauses) for (let i = c.start; i < c.start + c.len; i++) covered.add(i);
  let stray = unsure;
  for (let v = 1; v < shadow.length && !stray; v++) {
    if ((shadow[v] !== "tra" && shadow[v] !== "ung") || covered.has(v)) continue;
    for (let i = Math.max(0, v - 3); i < v; i++) {
      if (!covered.has(i) && membersMatching(members, [shadow[i]]).length > 0) stray = true;
    }
  }
  return { ...first, unsure: conflict || stray };
}
