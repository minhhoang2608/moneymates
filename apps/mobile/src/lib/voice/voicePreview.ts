import { groupCurrencyQuestion } from "../money";
import { parseSpokenExpense, type SpokenCategory, type SpokenCurrency, type SpokenMember } from "./parseSpokenExpense";

export type VoicePreviewField = "amount" | "name" | "payer" | "category";

export type VoicePreview = {
  /** Minor units of `currency`. */
  amount: number | null;
  currency: string;
  /** Another currency the sentence names: "Gửi" waits until the amount is given in `currency`. */
  otherCurrency: string | null;
  /** "Nhóm X dùng USD. Khoản này hết bao nhiêu USD?" when `otherCurrency` is set. */
  question: string | null;
  name: string;
  payer: { memberId: string | null; name: string };
  category: { id: string; name: string } | null;
  split: { mode: "equal"; count: number };
  groupName: string | null;
  /** Fields the rules could not fill: shown empty and left for the AI after "Gửi". */
  unknown: ReadonlySet<VoicePreviewField>;
  needsAi: boolean;
};

export type VoicePreviewOptions = {
  categories: readonly SpokenCategory[];
  members: readonly SpokenMember[];
  groupName: string | null;
  currency?: SpokenCurrency;
};

/** What Mate understood from the sentence, by on-device rules only (never the network). */
export function buildVoicePreview(text: string, opts: VoicePreviewOptions): VoicePreview {
  const p = parseSpokenExpense(text, {
    categories: opts.categories,
    members: opts.members.length ? opts.members : undefined,
    currency: opts.currency,
  });
  const unknown = new Set<VoicePreviewField>();
  if (p.amount === null || p.otherCurrency) unknown.add("amount");
  if (!p.note) unknown.add("name");
  if (!p.category) unknown.add("category");
  if (p.needsAi && !p.payer.matched && p.payer.memberId === null) unknown.add("payer");
  return {
    amount: p.amount,
    currency: p.currency,
    otherCurrency: p.otherCurrency,
    question: p.otherCurrency ? groupCurrencyQuestion(opts.groupName ?? "", p.currency) : null,
    name: p.note,
    payer: { memberId: p.payer.memberId, name: p.payer.name || "Tôi" },
    category: p.category,
    split: { mode: "equal", count: opts.members.length },
    groupName: opts.groupName,
    unknown,
    needsAi: p.needsAi,
  };
}
