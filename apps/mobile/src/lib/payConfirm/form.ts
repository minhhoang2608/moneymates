import type { NewGroupExpense } from "../../db/repositories/groupExpenseRepository";
import { formatVnd, parseAmount } from "../money";
import type { PayConfirmModel } from "./params";

/** True when the amount text parses to an integer > 0. */
export function canSubmit(amountText: string): boolean {
  return parseAmount(amountText).ok;
}

/** QR payment into a group: "Tôi" paid, split equally between all members. */
export function buildQrGroupExpense(
  model: PayConfirmModel,
  input: { amount: number; categoryId: string; note: string },
  groupId: string,
  members: { id: string; isMe: boolean }[],
  now: Date,
): NewGroupExpense {
  const payer = members.find((m) => m.isMe) ?? members[0];
  return {
    groupId,
    amount: input.amount,
    payerMemberId: payer.id,
    splitMode: "equal",
    shares: members.map((m) => ({ memberId: m.id })),
    occurredAt: now.toISOString(),
    categoryId: input.categoryId,
    note: input.note.trim(),
    source: "qr",
    qrData: model.payload || null,
  };
}

/** Digits-only text to edit when the field gets focus. */
export function amountEditText(text: string): string {
  const parsed = parseAmount(text);
  return parsed.ok ? String(parsed.vnd) : text;
}

/** Text shown in the amount field: digits while editing, "55.000đ" otherwise (invalid text stays as typed). */
export function amountFieldText(text: string, focused: boolean): string {
  const parsed = parseAmount(text);
  if (!parsed.ok) return text;
  return focused ? text : formatVnd(parsed.vnd);
}
