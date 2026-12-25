import { capitalizeFirst } from "../mate/capitalize";
import { trimSpendWords } from "../expenseName";
import type { ApiErrorCode } from "../../api/errors";
import { otherCurrencyOf, type ParseTextCurrency } from "../../api/parseText";
import type { GroupExpenseRepository } from "../../db/repositories/groupExpenseRepository";
import { evaluateSplitDraft } from "../group/splitDraft";
import { buildGroupExpenseInput } from "../transaction/form";
import type { AiParseResult } from "./resolveVoiceEntry";
import type { VoicePreview } from "./voicePreview";

const OTHER = "Khác";

export type SubmitVoiceInput = {
  text: string;
  preview: VoicePreview;
  groupId: string;
  members: readonly { id: string; name: string; isMe: boolean }[];
  categories: readonly { id: string; name: string }[];
  groupExpenses: Pick<GroupExpenseRepository, "createGroupExpense" | "updateGroupExpense">;
  aiAvailable: boolean;
  parseTextFn: (
    text: string,
    categories: string[],
    members?: string[],
    currency?: ParseTextCurrency,
  ) => Promise<AiParseResult>;
  /** The group's decimals, sent to the AI with `preview.currency` for a non-VND group. */
  decimals?: number;
  now?: Date;
  /** Reads the saved row again, so a late AI answer never overwrites an edit the user made meanwhile. */
  currentRow?: (id: string) => Promise<{ updated_at: string } | null>;
  /** The AI filled a field after the save: what already shows the expense has to reload. */
  onPatched?: () => void;
};

export type SubmitVoiceResult =
  | { ok: true; txnId: string }
  | { ok: false; error: "no_amount" | "no_payer" | "ai_failed" | "save"; aiError?: ApiErrorCode }
  | { ok: false; error: "other_currency"; code: string };

function aiCode(e: unknown): ApiErrorCode {
  return (e as { code?: ApiErrorCode })?.code ?? "network";
}

/**
 * "Gửi": saves the expense first (equal split over the group), then lets the AI fill only what the
 * rules left unknown. The save never waits on the network when the amount is known.
 */
export async function submitVoiceExpense(i: SubmitVoiceInput): Promise<SubmitVoiceResult> {
  const { preview, members, categories } = i;
  const aiNames = () => ({ cats: categories.map((c) => c.name), people: members.map((m) => m.name) });
  const useAi = i.aiAvailable && preview.needsAi;

  if (preview.otherCurrency) return { ok: false, error: "other_currency", code: preview.otherCurrency };
  const foreignGroup = preview.currency !== "VND";
  let amount = preview.amount;
  let aiTried: Promise<AiParseResult | null> | null = null;
  const askAi = () => {
    aiTried ??= (async () => {
      const { cats, people } = aiNames();
      return i.parseTextFn(
        i.text,
        cats,
        people,
        foreignGroup ? { currency: preview.currency, decimals: i.decimals ?? 2 } : undefined,
      );
    })();
    return aiTried;
  };

  if (amount === null) {
    if (!useAi) return { ok: false, error: "no_amount" };
    try {
      const ai = await askAi();
      const foreign = otherCurrencyOf(ai, preview.currency);
      if (foreign) return { ok: false, error: "other_currency", code: foreign };
      if (ai && Number.isInteger(ai.amount) && (ai.amount as number) > 0) amount = ai.amount as number;
    } catch (e) {
      return { ok: false, error: "ai_failed", aiError: aiCode(e) };
    }
    if (amount === null) return { ok: false, error: "no_amount" };
  }

  const me = members.find((m) => m.isMe) ?? members[0];
  let payerId = preview.payer.memberId ?? (preview.unknown.has("payer") ? undefined : me?.id);
  let payerAsked = false;
  if (!payerId && preview.unknown.has("payer")) {
    // The rules were unsure who paid: never save it as "me"; only the AI can name the payer.
    if (!useAi) return { ok: false, error: "no_payer" };
    try {
      const ai = await askAi();
      payerId = members.find((m) => m.name === ai?.payer)?.id;
      payerAsked = true;
    } catch (e) {
      return { ok: false, error: "ai_failed", aiError: aiCode(e) };
    }
    if (!payerId) return { ok: false, error: "no_payer" };
  }
  if (!payerId) return { ok: false, error: "save" };
  const split = evaluateSplitDraft({
    amount,
    mode: "equal",
    members: members.map((m) => m.id),
    ticked: new Set(members.map((m) => m.id)),
    amountInputs: {},
    percentInputs: {},
  });
  if (!split.ok) return { ok: false, error: "save" };
  const otherId = categories.find((c) => c.name === OTHER)?.id ?? null;
  const categoryId = preview.category?.id ?? otherId;
  if (!categoryId) return { ok: false, error: "save" };

  let txnId: string;
  let savedAt: string;
  try {
    const row = await i.groupExpenses.createGroupExpense(
      buildGroupExpenseInput(
        {
          type: "expense",
          amount,
          category_id: categoryId,
          note: capitalizeFirst(preview.name),
          occurred_at: (i.now ?? new Date()).toISOString(),
          photo_uri: null,
          group_id: i.groupId,
        },
        { payerMemberId: payerId, splitMode: "equal", shares: split.shares },
        "voice",
      ),
    );
    txnId = row.id;
    savedAt = row.updated_at;
  } catch {
    return { ok: false, error: "save" };
  }

  // Background enrichment: patch only fields the rules left unknown. Failures keep what was saved.
  const wantsCategory = !preview.category;
  const wantsPayer = preview.unknown.has("payer") && !payerAsked;
  const wantsName = !preview.name;
  if (useAi && (wantsCategory || wantsPayer || wantsName)) {
    void askAi()
      .then(async (ai) => {
        if (!ai) return;
        const patch: { categoryId?: string; payerMemberId?: string; note?: string } = {};
        if (wantsCategory) {
          const id = categories.find((c) => c.name === ai.category)?.id;
          if (id) patch.categoryId = id;
        }
        if (wantsPayer) {
          const id = members.find((m) => m.name === ai.payer)?.id;
          if (id) patch.payerMemberId = id;
        }
        const note = typeof ai.note === "string" ? ai.note.trim() : "";
        const name = trimSpendWords(note);
        if (wantsName && name) patch.note = capitalizeFirst(name);
        if (Object.keys(patch).length === 0) return;
        if (i.currentRow && (await i.currentRow(txnId))?.updated_at !== savedAt) return;
        await i.groupExpenses.updateGroupExpense(txnId, patch);
        i.onPatched?.();
      })
      .catch(() => undefined);
  }
  return { ok: true, txnId };
}
