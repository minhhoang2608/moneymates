import type { ExpenseBillInput } from "../../db/repositories/expenseBill";
import type { NewGroupExpense, ShareInput, SplitMode } from "../../db/repositories/groupExpenseRepository";
import type { TransactionSource } from "../../db/repositories/transactionRepository";
import { formatVnd, parseAmount, parseMoneyInput } from "../money";

export type FormType = "expense" | "income";

export type FormState = {
  type: FormType;
  amountText: string;
  /** Currency of the group; VND (shorthand allowed) when left out. */
  currency?: { code: string; minorDigits: number };
  categoryId: string | null;
  note: string;
  occurredAt: Date;
  photoUri: string | null;
  /** Target group of a new expense. Null while "Chưa chọn nhóm". */
  groupId: string | null;
  /** Editing a legacy personal row: no group needed. Defaults to true (new entries). */
  requireGroup?: boolean;
};

export type FormInput = {
  type: FormType;
  amount: number;
  category_id: string;
  note: string;
  occurred_at: string;
  photo_uri: string | null;
  group_id: string | null;
};

export type FormErrors = { amount?: true; category?: true; group?: true };

export type ValidateResult = { ok: true; input: FormInput } | { ok: false; errors: FormErrors };

export function validateForm(s: FormState): ValidateResult {
  const parsed =
    s.currency && s.currency.code !== "VND"
      ? ((m) => (m.ok ? ({ ok: true, vnd: m.minor } as const) : m))(
          parseMoneyInput(s.amountText, s.currency.minorDigits),
        )
      : parseAmount(s.amountText);
  const errors: FormErrors = {};
  if (!parsed.ok) errors.amount = true;
  if (!s.categoryId) errors.category = true;
  if ((s.requireGroup ?? true) && !s.groupId) errors.group = true;
  if (!parsed.ok || !s.categoryId || errors.group) return { ok: false, errors };
  return {
    ok: true,
    input: {
      type: s.type,
      amount: parsed.vnd,
      category_id: s.categoryId,
      note: s.note.trim(),
      occurred_at: s.occurredAt.toISOString(),
      photo_uri: s.photoUri,
      group_id: s.groupId,
    },
  };
}

/** Arguments for `groupExpenses.createGroupExpense`: always a group expense, never a personal row. */
export function buildGroupExpenseInput(
  input: FormInput & { group_id: string },
  split: { payerMemberId: string; splitMode: SplitMode; shares: ShareInput[]; bill?: ExpenseBillInput | null },
  source: TransactionSource,
): NewGroupExpense {
  return {
    groupId: input.group_id,
    amount: input.amount,
    payerMemberId: split.payerMemberId,
    splitMode: split.splitMode,
    shares: split.shares,
    occurredAt: input.occurred_at,
    categoryId: input.category_id,
    note: input.note,
    source,
    photoUri: input.photo_uri,
    ...(split.bill ? { bill: split.bill } : {}),
  };
}

/** "50.000đ" for expenses (no minus sign, docs/design/README.md), "+25.000.000đ" for income. */
export function signedAmountLabel(type: FormType, vnd: number): string {
  return `${type === "expense" ? "" : "+"}${formatVnd(vnd)}`;
}

const pad = (n: number) => String(n).padStart(2, "0");

/** "Hôm nay, 14:20" / "Hôm qua, 19:30" / "dd/MM/yyyy, HH:mm" in local time. */
export function formatTxnDateLabel(date: Date, now: Date): string {
  const time = `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  const dayStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.round((dayStart(now) - dayStart(date)) / 86_400_000);
  if (diffDays === 0) return `Hôm nay, ${time}`;
  if (diffDays === 1) return `Hôm qua, ${time}`;
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}, ${time}`;
}
