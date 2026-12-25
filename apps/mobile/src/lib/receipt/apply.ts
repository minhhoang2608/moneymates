import type { CategoryRow } from "@/db/repositories";
import type { NewGroupExpense } from "@/db/repositories/groupExpenseRepository";
import type { ReceiptCandidate } from "@/db/repositories/handOffRepository";
import { needsRate, vndToGroupAmount } from "@/lib/money/exchangeRate";
import { OTHER_NAME, pickInitialCategory } from "@/lib/payConfirm/category";

import { MATCH_WINDOW_MS, matchReceipt, toPendingHandOff } from "./match";
import type { ParsedReceipt } from "./rules";

export type ReceiptGroup = {
  id: string;
  currency: string;
  exchange_rate: number | null | undefined;
  members: { id: string; isMe: boolean }[];
};

export type ReceiptDeps = {
  handOffs: {
    listReceiptCandidates: (since: Date) => Promise<ReceiptCandidate[]>;
    markPaid: (id: string, signal: "receipt") => Promise<boolean>;
    attachReceipt: (id: string, uri: string) => Promise<unknown>;
    detachReceipt: (id: string) => Promise<unknown>;
    clearPaidSignal: (id: string, signal: "receipt") => Promise<void>;
  };
  groups: {
    getGroup: (id: string) => Promise<ReceiptGroup>;
    updateGroup: (id: string, patch: { exchange_rate: number | null }) => Promise<ReceiptGroup>;
  };
  groupExpenses: { createGroupExpense: (input: NewGroupExpense) => Promise<unknown> };
  categories: { listByKind: (kind: "expense") => Promise<CategoryRow[]> };
};

export type ReceiptDraft = {
  source: "receipt";
  uri: string;
  amount: number | null;
  recipient: string;
  note: string;
  categoryId: string | null;
  occurredAt: string;
};

export type UndoHandle = { handOffId: string; paidByUs: boolean };

export type ApplyResult =
  { kind: "matched"; handOffId: string; undo: UndoHandle } | { kind: "new"; draft: ReceiptDraft };

export async function applyReceipt(
  deps: ReceiptDeps,
  input: { uri: string; parsed: ParsedReceipt; now: Date },
): Promise<ApplyResult> {
  const { uri, parsed, now } = input;
  if (parsed.amount !== null) {
    const rows = await deps.handOffs.listReceiptCandidates(new Date(now.getTime() - MATCH_WINDOW_MS));
    const hit = matchReceipt(parsed, rows.map(toPendingHandOff), now);
    if (hit) {
      const paidByUs = await deps.handOffs.markPaid(hit.handOffId, "receipt");
      await deps.handOffs.attachReceipt(hit.handOffId, uri);
      return { kind: "matched", handOffId: hit.handOffId, undo: { handOffId: hit.handOffId, paidByUs } };
    }
  }
  const categories = await deps.categories.listByKind("expense");
  const occurredAt = parsed.paidAt ?? now.toISOString();
  if (parsed.amount === null) {
    const other = categories.find((c) => c.name === OTHER_NAME)?.id ?? categories[0]?.id ?? null;
    return {
      kind: "new",
      draft: { source: "receipt", uri, amount: null, recipient: "", note: "", categoryId: other, occurredAt },
    };
  }
  const recipient = parsed.recipient ?? "";
  return {
    kind: "new",
    draft: {
      source: "receipt",
      uri,
      amount: parsed.amount,
      recipient,
      note: parsed.message ?? "",
      categoryId: pickInitialCategory(categories, parsed.recipient, parsed.message).id,
      occurredAt,
    },
  };
}

export async function undoReceipt(deps: ReceiptDeps, handle: UndoHandle): Promise<void> {
  await deps.handOffs.detachReceipt(handle.handOffId);
  if (handle.paidByUs) await deps.handOffs.clearPaidSignal(handle.handOffId, "receipt");
}

/** Saves a receipt as a group expense: "Tôi" paid, split equally between all members. */
export async function saveReceiptTransaction(
  deps: ReceiptDeps,
  draft: ReceiptDraft,
  groupId: string | null,
  opts: { rateX10000?: number | null; minorDigits: number } = { minorDigits: 2 },
): Promise<unknown> {
  if (!groupId) throw new Error("no_group");
  if (draft.amount === null || !Number.isInteger(draft.amount) || draft.amount <= 0 || !draft.categoryId) {
    throw new Error("invalid_amount");
  }
  let g = await deps.groups.getGroup(groupId);
  if (needsRate(g) && opts.rateX10000 != null)
    g = await deps.groups.updateGroup(g.id, { exchange_rate: opts.rateX10000 });
  // The receipt amount is VND: it is converted at the group rate, never saved as a foreign amount.
  const converted = vndToGroupAmount(draft.amount, g, opts.minorDigits);
  if (!converted.ok) throw new Error("needs_rate");
  const payer = g.members.find((m) => m.isMe) ?? g.members[0];
  return deps.groupExpenses.createGroupExpense({
    groupId: g.id,
    amount: converted.minor,
    payerMemberId: payer.id,
    splitMode: "equal",
    shares: g.members.map((m) => ({ memberId: m.id })),
    occurredAt: draft.occurredAt,
    categoryId: draft.categoryId,
    note: draft.note.trim() || draft.recipient,
    source: "receipt",
    attachmentUri: draft.uri,
  });
}
