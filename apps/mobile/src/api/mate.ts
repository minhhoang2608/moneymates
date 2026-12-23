import { isLocalDate } from "@/lib/stats/dayPopup";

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

export const MATE_SENTENCE_MAX = 300;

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
  const body: MateAiRequest = { sentence: sentence.slice(0, MATE_SENTENCE_MAX), categories, members };
  return readMateAnswer(await apiPost<unknown>("/ai/mate", body));
}
