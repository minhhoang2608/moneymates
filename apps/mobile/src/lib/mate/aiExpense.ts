import { suggestCategory } from "../category";
import { pickName } from "../expenseName";
import { isLocalDate } from "../stats/dayPopup";
import type { MateAiExpense } from "../../api/mate";
import { toLocalDate } from "./dayWords";
import type { MateGroup } from "./groupDetect";
import type { MateCategory, MateDraft, MateHints } from "./parseExpense";

const MAX_NAME = 100;
const bare = (s: string) =>
  s
    .normalize("NFC")
    .toLowerCase()
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");

/**
 * The AI's name only when all its words are in the sentence, in order. Returns the user's own words (their
 * spelling and case), so text written by the AI never leaves this function.
 */
export function nameFromSentence(aiName: string | null, sentence: string): string | null {
  const wanted = (aiName ?? "").split(/\s+/).map(bare).filter(Boolean);
  if (wanted.length === 0) return null;
  const words = sentence.normalize("NFC").split(/\s+/).filter(Boolean);
  const out: string[] = [];
  let from = 0;
  for (const w of wanted) {
    const at = words.findIndex((x, i) => i >= from && bare(x) === w);
    if (at < 0) return null;
    out.push(words[at]);
    from = at + 1;
  }
  const name = out.join(" ").replace(/^[\s.,;!?]+|[\s.,;!?]+$/g, "");
  return name && name.length <= MAX_NAME ? name : null;
}

export type AiDraft = Omit<MateDraft, "groupSwitched" | "payerId"> & {
  /** Null when the sentence names a payer neither the rules nor the AI could match: ask, never guess. */
  payerId: string | null;
};

/** Builds the draft from a validated AI answer. Every value is checked against the app's own data again. */
export function draftFromAi(
  ai: MateAiExpense & { amount: number },
  hints: MateHints,
  group: MateGroup,
  categories: readonly MateCategory[],
  now: Date,
): AiDraft {
  const me = group.members.find((m) => m.isMe);
  const named = group.members.find((m) => m.name === ai.payer)?.id ?? hints.payerId;
  const payerId = named ?? (hints.payerQuestion ? null : (me?.id ?? null));
  const name = pickName(hints.name, nameFromSentence(ai.name, hints.sentence)) || hints.sentence.slice(0, MAX_NAME);
  const expense = categories.filter((c) => c.type === "expense");
  const suggested = suggestCategory(null, name)?.name;
  const categoryId =
    expense.find((c) => c.name === ai.category)?.id ?? expense.find((c) => c.name === suggested)?.id ?? null;
  const today = toLocalDate(now);
  const aiDate = ai.date && isLocalDate(ai.date) && ai.date <= today ? ai.date : null;
  return {
    groupId: group.id,
    name,
    amount: ai.amount,
    currency: group.currency?.code ?? "VND",
    payerId,
    split: { mode: "equal", memberIds: hints.shareIds ?? group.members.map((m) => m.id) },
    categoryId,
    date: hints.date ?? aiDate ?? today,
  };
}
