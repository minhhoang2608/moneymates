import { normalizeToken } from "../voice/numberWords";

export type MateMember = { id: string; name: string; isMe: boolean };
export type MateGroup = { id: string; name: string; members: MateMember[] };

const PREFIX = /^\s*(?:trip|nhóm|nhom|chuyến|chuyen)\s+([^,]+?)\s*,\s*([\s\S]*)$/i;

/** Group name without a trailing "MM/YYYY" or date suffix ("Long An 01/2027" → "Long An"). */
export function shortGroupName(name: string): string {
  return name
    .normalize("NFC")
    .replace(/\s+\d{1,2}\/\d{1,2}(?:\/\d{2,4})?$/, "")
    .replace(/\s+\d{1,2}\/\d{4}$/, "")
    .trim();
}

const tokensOf = (s: string) => s.split(/\s+/).map(normalizeToken).filter(Boolean);

export type GroupPrefix = { mentioned: string; rest: string };

/** Splits "Trip Long An, An trả lẩu 800k" into the mentioned name and the rest, or null. */
export function splitGroupPrefix(text: string): GroupPrefix | null {
  const m = PREFIX.exec(text.normalize("NFC"));
  return m ? { mentioned: m[1].trim(), rest: m[2].trim() } : null;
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
