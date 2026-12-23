import { isLocalDate } from "@/lib/stats/dayPopup";
import { normalizeToken } from "@/lib/voice/numberWords";

import { apiPost } from "./client";

/** Contract of `POST /ai/mate` (#557). Nothing else about the user is sent. */
export type MateAiRequest = { sentence: string; categories: string[]; members: string[] };

export type MateAiExpense = {
  /** Integer VND. */
  amount: number;
  name: string | null;
  payer: string | null;
  category: string | null;
  split: "equal";
  /** `YYYY-MM-DD`. */
  date: string | null;
};

export const MATE_QUERY_TYPES = [
  "owed_to_me",
  "i_owe",
  "group_total",
  "by_category",
  "by_person",
  "by_day",
  "recent",
] as const;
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

const REFUSE: MateAiAnswer = { intent: "refuse" };
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const textOrNull = (v: unknown): v is string | null => v === null || typeof v === "string";

/** Rebuilds the answer field by field. Anything outside the contract is a refusal. */
export function readMateAnswer(raw: unknown): MateAiAnswer {
  if (!isRecord(raw)) return REFUSE;
  if (raw.intent === "query") {
    const type = isRecord(raw.query) ? raw.query.type : null;
    const known = MATE_QUERY_TYPES.find((t) => t === type);
    return known ? { intent: "query", type: known } : REFUSE;
  }
  if (raw.intent !== "add_expense" || !isRecord(raw.expense)) return REFUSE;
  const { amount, name, payer, category, split, date } = raw.expense;
  if (typeof amount !== "number" || !Number.isSafeInteger(amount) || amount <= 0 || split !== "equal") return REFUSE;
  if (!textOrNull(name) || !textOrNull(payer) || !textOrNull(category) || !textOrNull(date)) return REFUSE;
  if (date !== null && !isLocalDate(date)) return REFUSE;
  return { intent: "add_expense", expense: { amount, name, payer, category, split, date } };
}

/** Throws an ApiError when the server can't answer; the caller then offers "Thử lại" / "Nhập tay". */
export async function askMate({ sentence, categories, members }: MateAiRequest): Promise<MateAiAnswer> {
  const body: MateAiRequest = {
    sentence: sentence.slice(0, MATE_LIMITS.sentence),
    categories: usable(categories).slice(0, MATE_LIMITS.categories),
    members: pickMembers(members, sentence),
  };
  return readMateAnswer(await apiPost<unknown>("/ai/mate", body, { timeoutMs: MATE_TIMEOUT_MS }));
}
