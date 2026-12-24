import type { NewGroupExpense } from "../../db/repositories/groupExpenseRepository";
import { formatVnd, parseAmount } from "../money";
import { needsRate, parseExchangeRate, vndToGroupAmount } from "../money/exchangeRate";
import type { PayConfirmModel } from "./params";

/** True when the amount text parses to an integer > 0. */
export function canSubmit(amountText: string): boolean {
  return parseAmount(amountText).ok;
}

export type PayGroup = {
  currency: string;
  exchange_rate: number | null | undefined;
  members: { id: string; isMe: boolean }[];
};

/**
 * What the rate field needs for the selected group: `needsField` when the group is foreign and has no rate,
 * `rateX10000` the typed rate, `ok` when paying is allowed as far as the rate goes.
 */
export function payGroupRate(
  group: { currency: string; exchange_rate: number | null | undefined },
  rateText: string,
): { needsField: boolean; rateX10000: number | null; ok: boolean } {
  if (!needsRate(group)) return { needsField: false, rateX10000: null, ok: true };
  const r = parseExchangeRate(rateText);
  return { needsField: true, rateX10000: r.ok ? r.rateX10000 : null, ok: r.ok };
}

/**
 * QR payment into a group: "Tôi" paid, split equally between all members. `amount` is VND from the QR and is
 * converted to the group currency at the group rate. Without a rate it throws, so a VND amount is never saved
 * as a foreign one.
 */
export function buildQrGroupExpense(
  model: PayConfirmModel,
  input: { amount: number; categoryId: string; note: string },
  groupId: string,
  group: PayGroup,
  minorDigits: number,
  now: Date,
): NewGroupExpense {
  const converted = vndToGroupAmount(input.amount, group, minorDigits);
  if (!converted.ok) throw new Error("needs_rate");
  const members = group.members;
  const payer = members.find((m) => m.isMe) ?? members[0];
  return {
    groupId,
    amount: converted.minor,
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
