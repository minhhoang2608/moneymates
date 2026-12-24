import { normalizeToken } from "./voice/numberWords";

/** Spending words (accent-free) that only mean "this cost <amount>": they never belong to a name. */
const SPEND_WORDS = new Set(["het", "ton"]);

type AmountPhrase = { start: number };

/**
 * Indices of a "hết"/"tốn" word directly before an amount phrase. The same word anywhere else
 * ("bánh hết hạn 20k") stays in the name. `shadow` is the accent-free token list.
 */
export function spendWordsBeside(shadow: readonly string[], amounts: readonly AmountPhrase[]): number[] {
  const out: number[] = [];
  for (const a of amounts) {
    if (a.start > 0 && SPEND_WORDS.has(shadow[a.start - 1])) out.push(a.start - 1);
  }
  return out;
}

/** Trims punctuation at the ends and collapses spaces. */
export function cleanExpenseName(s: string): string {
  return s
    .replace(/^[\s.,;!?]+|[\s.,;!?]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Drops a leading or trailing "hết"/"tốn" word (an AI name may carry the spending word). */
export function trimSpendWords(name: string): string {
  const words = cleanExpenseName(name).split(" ").filter(Boolean);
  while (words.length > 1 && SPEND_WORDS.has(normalizeToken(words[0]))) words.shift();
  while (words.length > 1 && SPEND_WORDS.has(normalizeToken(words[words.length - 1]))) words.pop();
  return words.length === 1 && SPEND_WORDS.has(normalizeToken(words[0])) ? "" : words.join(" ");
}

/**
 * The name to keep when rules and AI both name an expense: the rule name when the AI only lost its
 * leading verb (AI "sáng" vs rules "ăn sáng"), otherwise the AI name without hết/tốn.
 */
export function pickName(ruleName: string | null | undefined, aiName: string | null | undefined): string {
  const rule = cleanExpenseName(ruleName ?? "");
  const ai = trimSpendWords(aiName ?? "");
  if (!ai) return rule;
  if (!rule) return ai;
  const ruleWords = rule.split(" ").map(normalizeToken);
  const aiWords = ai.split(" ").map(normalizeToken);
  const lostVerb = ruleWords.length === aiWords.length + 1 && aiWords.every((w, i) => ruleWords[i + 1] === w);
  return lostVerb ? rule : ai;
}
