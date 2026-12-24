import type { ApiErrorCode } from "../../api/errors";
import { pickName } from "../expenseName";
import { otherCurrencyOf, type ParseTextCurrency } from "../../api/parseText";
import { parseSpokenExpense, type SpokenCategory, type SpokenCurrency, type SpokenMember } from "./parseSpokenExpense";

export type AiParseResult = {
  amount: number | null;
  note: string | null;
  category: string | null;
  payer: string | null;
  other_currency?: string | null;
};

export type VoiceEntry = {
  amount: number | null;
  note: string;
  categoryId: string | null;
  payerMemberId: string | null;
  /** Another currency than the group's, named by the sentence or the AI: nothing may be saved. */
  otherCurrency?: string;
  aiError?: ApiErrorCode;
};

export type ResolveVoiceOptions = {
  categories: readonly SpokenCategory[];
  members?: readonly SpokenMember[];
  aiAvailable: boolean;
  /** The group's currency; VND (the default) keeps today's behaviour. */
  currency?: SpokenCurrency;
  parseTextFn: (
    text: string,
    categories: string[],
    members?: string[],
    currency?: ParseTextCurrency,
  ) => Promise<AiParseResult>;
};

const OTHER = "Khác";

/** Offline rules first; the AI only fills what they were unsure about. Never throws. */
export async function resolveVoiceEntry(text: string, opts: ResolveVoiceOptions): Promise<VoiceEntry> {
  const { categories, members, aiAvailable, parseTextFn } = opts;
  const off = parseSpokenExpense(text, { categories, members, currency: opts.currency });
  const other = categories.find((c) => c.name === OTHER)?.id ?? null;
  const out: VoiceEntry = {
    amount: off.amount,
    note: off.note,
    categoryId: off.category?.id ?? null,
    payerMemberId: off.payer.matched ? off.payer.memberId : null,
  };
  if (off.otherCurrency) out.otherCurrency = off.otherCurrency;
  if (off.needsAi && aiAvailable && !out.otherCurrency) {
    try {
      const ai = await (parseTextFn as (...a: unknown[]) => Promise<AiParseResult>)(
        text,
        categories.map((c) => c.name),
        members?.map((m) => m.name),
        ...(opts.currency && opts.currency.code !== "VND"
          ? [{ currency: opts.currency.code, decimals: opts.currency.minorDigits }]
          : []),
      );
      const foreign = otherCurrencyOf(ai, off.currency);
      if (foreign && out.amount === null) out.otherCurrency = foreign;
      else if (out.amount === null && Number.isInteger(ai?.amount) && (ai.amount as number) > 0) out.amount = ai.amount;
      const note = typeof ai?.note === "string" ? ai.note.trim() : "";
      if (note) out.note = pickName(off.note, note);
      if (out.categoryId === null) out.categoryId = categories.find((c) => c.name === ai?.category)?.id ?? null;
      if (out.payerMemberId === null && members) {
        out.payerMemberId = members.find((m) => m.name === ai?.payer)?.id ?? null;
      }
    } catch (e) {
      const code = (e as { code?: ApiErrorCode })?.code;
      out.aiError = code ?? "network";
      out.categoryId = null;
    }
  }
  out.categoryId ??= other;
  return out;
}
