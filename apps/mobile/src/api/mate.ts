import { MATE_QUERY_TYPES, readMateAnswer } from "@/lib/mate/guard";
import { normalizeToken } from "@/lib/voice/numberWords";

import { apiPost } from "./client";

export { MATE_QUERY_TYPES, readMateAnswer };

/** Contract of `POST /ai/mate` (#557). Nothing else about the user is sent. */
export type MateAiRequest = {
  sentence: string;
  categories: string[];
  members: string[];
  /** The group's currency, sent only for a non-VND group so VND requests stay as they were. */
  currency?: string;
  decimals?: number;
};

export type MateAiExpense = {
  /** Integer minor units of the sent currency (VND without one); null when `other_currency` is set. */
  amount: number | null;
  /** Code of another currency the sentence names, or null. */
  other_currency?: string | null;
  name: string | null;
  payer: string | null;
  category: string | null;
  split: "equal";
  /** `YYYY-MM-DD`. */
  date: string | null;
};

export type MateQueryType = (typeof MATE_QUERY_TYPES)[number];

export type MateAiAnswer =
  { intent: "add_expense"; expense: MateAiExpense } | { intent: "query"; type: MateQueryType } | { intent: "refuse" };

/** What the server accepts (`MateRequestSerializer`); a longer list or text is a 400 for the whole sentence. */
export const MATE_LIMITS = { sentence: 300, categories: 50, members: 20, name: 100 } as const;

/** The server tries several models for up to 20 s before it gives up, so the default 5 s would cut it off. */
export const MATE_TIMEOUT_MS = 22_000;

const usable = (names: string[]) => names.filter((n) => n.trim() && n.length <= MATE_LIMITS.name);

/** Members named in the sentence come first, so a large group still sends the ones that matter. */
function pickMembers(members: string[], sentence: string): string[] {
  const all = usable(members);
  if (all.length <= MATE_LIMITS.members) return all;
  const words = new Set(sentence.split(/\s+/).map(normalizeToken).filter(Boolean));
  const named = all.filter((m) => m.split(/\s+/).some((part) => words.has(normalizeToken(part))));
  return [...new Set([...named, ...all])].slice(0, MATE_LIMITS.members);
}

/** Throws an ApiError when the server can't answer; the caller then offers "Thử lại" / "Nhập tay". */
export async function askMate(
  { sentence, categories, members, currency, decimals }: MateAiRequest,
  opts: { signal?: AbortSignal } = {},
): Promise<MateAiAnswer> {
  const body: MateAiRequest = {
    sentence: sentence.slice(0, MATE_LIMITS.sentence),
    categories: usable(categories).slice(0, MATE_LIMITS.categories),
    members: pickMembers(members, sentence),
    ...(currency && currency !== "VND" ? { currency, decimals: decimals ?? 2 } : {}),
  };
  return readMateAnswer(await apiPost<unknown>("/ai/mate", body, { timeoutMs: MATE_TIMEOUT_MS, signal: opts.signal }));
}
