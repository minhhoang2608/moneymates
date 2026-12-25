import { normalizeToken } from "../voice/numberWords";

export type MateMember = { id: string; name: string; isMe: boolean };
export type MateGroupCurrency = { code: string; minorDigits: number };
/** `currency` is VND when absent. */
export type MateGroup = { id: string; name: string; members: MateMember[]; currency?: MateGroupCurrency };

/** Group name without a trailing "MM/YYYY" or date suffix ("Long An 01/2027" → "Long An"). */
export function shortGroupName(name: string): string {
  return name
    .normalize("NFC")
    .replace(/\s+\d{1,2}\/\d{1,2}(?:\/\d{2,4})?$/, "")
    .replace(/\s+\d{1,2}\/\d{4}$/, "")
    .trim();
}

const tokensOf = (s: string) => s.split(/\s+/).map(normalizeToken).filter(Boolean);

export type GroupPhrase =
  | { kind: "one"; group: MateGroup; rest: string }
  | { kind: "several"; options: MateGroup[]; rest: string }
  | { kind: "unknown"; mentioned: string; rest: string };

const GROUP_WORDS = new Set(["nhom", "trip", "chuyen"]);
/** Words after "nhóm" that make it a generic phrase ("nhóm mình", "cả nhóm"), not a group name. */
const GENERIC_NEXT = new Set(["minh", "toi", "nay", "ban", "nhau", "khac", "moi"]);
const GENERIC_PREV = new Set(["ca", "chia"]);
/** Where an unknown, comma-less group name ends. */
const NAME_STOPS = new Set([
  "tra",
  "chi",
  "mua",
  "an",
  "uong",
  "minh",
  "toi",
  "het",
  "ung",
  "ghi",
  "vao",
  "cho",
  "tien",
  "do",
  "di",
]);

/**
 * Finds the group a sentence names: "ghi vào nhóm X …", "… vào/cho nhóm X", "nhóm X …", "Trip X, …" or a
 * bare "X, …". After a group word a shortened name that starts a group's name also counts. The phrase is
 * cut out of `rest`, which keeps the user's wording.
 */
export function findGroupPhrase(text: string, groups: readonly MateGroup[]): GroupPhrase | null {
  const words = text.normalize("NFC").trim().split(/\s+/).filter(Boolean);
  const norm = words.map(normalizeToken);
  const names = groups.map((g) => ({ g, t: tokensOf(shortGroupName(g.name)) })).filter((x) => x.t.length > 0);
  const restOf = (from: number, to: number) =>
    words
      .filter((_, i) => i < from || i >= to)
      .join(" ")
      .replace(/^[\s.,;!?]+/, "")
      .trim();

  for (let i = 0; i < words.length; i++) {
    if (!GROUP_WORDS.has(norm[i])) continue;
    if (i > 0 && GENERIC_PREV.has(norm[i - 1])) continue;
    const s = i + 1;
    if (s >= words.length || GENERIC_NEXT.has(norm[s])) continue;
    let from = i;
    if (i > 0 && (norm[i - 1] === "vao" || norm[i - 1] === "cho")) {
      from = i - 1;
      if (from > 0 && norm[from - 1] === "ghi") from--;
    } else if (i > 0 && norm[i - 1] === "ghi") from = i - 1;

    // Longest run of tokens that equals a whole name, else the longest leading part of one.
    let exact = 0;
    let exactGroups: MateGroup[] = [];
    let prefix = 0;
    let prefixGroups: MateGroup[] = [];
    for (const { g, t } of names) {
      let n = 0;
      while (n < t.length && s + n < words.length && norm[s + n] === t[n]) {
        n++;
        if (/,$/.test(words[s + n - 1])) break;
      }
      if (n === 0) continue;
      if (n === t.length) {
        if (n > exact) [exact, exactGroups] = [n, []];
        if (n === exact) exactGroups.push(g);
      } else {
        if (n > prefix) [prefix, prefixGroups] = [n, []];
        if (n === prefix) prefixGroups.push(g);
      }
    }
    const [len, hits] = exact > 0 ? [exact, exactGroups] : [prefix, prefixGroups];
    if (len > 0) {
      const rest = restOf(from, s + len);
      return hits.length === 1 ? { kind: "one", group: hits[0], rest } : { kind: "several", options: hits, rest };
    }

    // Unknown name: up to the comma, else until an amount, a verb or payer word.
    let end = s;
    while (end < words.length) {
      const hasComma = /,$/.test(words[end]);
      if (!hasComma && (/\d/.test(norm[end]) || NAME_STOPS.has(norm[end]))) break;
      end++;
      if (hasComma) break;
    }
    if (end === s) continue;
    const mentioned = words
      .slice(s, end)
      .join(" ")
      .replace(/[\s,]+$/, "");
    if (!mentioned) continue;
    return { kind: "unknown", mentioned, rest: restOf(from, end) };
  }

  // A bare "X, …": the words before the first comma are one group's whole name.
  const comma = words.findIndex((w) => /,$/.test(w));
  if (comma >= 0) {
    const want = norm.slice(0, comma + 1).join(" ");
    const hits = names.filter((x) => x.t.join(" ") === want).map((x) => x.g);
    if (hits.length === 1) return { kind: "one", group: hits[0], rest: restOf(0, comma + 1) };
    if (hits.length > 1) return { kind: "several", options: hits, rest: restOf(0, comma + 1) };
  }
  return null;
}

/** Groups whose short name equals the mentioned name (accent- and case-insensitive). */
export function matchGroupsByName(groups: readonly MateGroup[], mentioned: string): MateGroup[] {
  const want = tokensOf(mentioned).join(" ");
  if (!want) return [];
  return groups.filter((g) => tokensOf(shortGroupName(g.name)).join(" ") === want);
}

/** Groups whose short name appears as whole consecutive tokens in the text. */
export function findBareMentions(groups: readonly MateGroup[], text: string): MateGroup[] {
  const tokens = tokensOf(text);
  return groups.filter((g) => {
    const kw = tokensOf(shortGroupName(g.name));
    if (kw.length === 0) return false;
    for (let i = 0; i + kw.length <= tokens.length; i++) {
      if (kw.every((t, j) => tokens[i + j] === t)) return true;
    }
    return false;
  });
}
