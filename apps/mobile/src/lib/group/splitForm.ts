import { vi } from "@/i18n/vi";

import { formatMoney, minorToInputText } from "../money";
import { VND, type Currency } from "../currency/catalog";
import { splitEqual } from "../split";
import { evaluateSplitDraft, type DraftMode, type SplitDraft } from "./splitDraft";

type Inputs = Record<string, string>;

/** The split part of the expense form, as the user left it. */
export type SplitForm = {
  mode: DraftMode;
  /** Members who did not join. New members are in by default. */
  unticked: string[];
  /** Typed values by member id; null until the user types, so the equal split still follows the amount. */
  amountInputs: Inputs | null;
  percentInputs: Inputs | null;
};

export const EQUAL_SPLIT: SplitForm = { mode: "equal", unticked: [], amountInputs: null, percentInputs: null };

export type SplitView = {
  ticked: Set<string>;
  /** What the amount and percent fields show. */
  amountInputs: Inputs;
  percentInputs: Inputs;
  draft: SplitDraft;
};

/** Basis points → "33,34", "50". */
export function percentText(bp: number): string {
  const whole = Math.floor(bp / 100);
  const frac = bp % 100;
  return frac === 0 ? String(whole) : `${whole},${String(frac).padStart(2, "0").replace(/0$/, "")}`;
}

/** The form of a saved split. Members without a share (also those added later) stay unticked. */
export function splitFromStored(
  mode: DraftMode,
  shares: { memberId: string; amount: number; value: number | null }[],
  memberIds: string[],
  currency: Currency = VND,
): SplitForm {
  const joined = new Set(shares.map((s) => s.memberId));
  const inputs = (toText: (s: (typeof shares)[number]) => string): Inputs =>
    Object.fromEntries(shares.map((s) => [s.memberId, toText(s)]));
  return {
    mode,
    unticked: memberIds.filter((id) => !joined.has(id)),
    amountInputs: mode === "amount" ? inputs((s) => minorToInputText(s.amount, currency.minorDigits)) : null,
    percentInputs: mode === "percent" ? inputs((s) => percentText(s.value ?? 0)) : null,
  };
}

function equalInputs(total: number, ids: string[], toText: (n: number) => string): Inputs {
  if (ids.length === 0) return {};
  const r = splitEqual(total, ids);
  return r.ok ? Object.fromEntries(r.shares.map((s) => [s.memberId, toText(s.amount)])) : {};
}

/** Evaluates the form for an amount. An empty field counts as 0, so the banner shows what is still missing. */
export function viewSplit(
  form: SplitForm,
  memberIds: string[],
  amount: number | null,
  currency: Currency = VND,
): SplitView {
  const ids = memberIds.filter((id) => !form.unticked.includes(id));
  const amountInputs =
    form.amountInputs ?? (amount ? equalInputs(amount, ids, (n) => minorToInputText(n, currency.minorDigits)) : {});
  const percentInputs = form.percentInputs ?? equalInputs(10_000, ids, percentText);
  const orZero = (inputs: Inputs): Inputs => Object.fromEntries(ids.map((id) => [id, inputs[id]?.trim() || "0"]));
  const ticked = new Set(ids);
  const draft = evaluateSplitDraft({
    amount,
    mode: form.mode,
    members: memberIds,
    ticked,
    amountInputs: orZero(amountInputs),
    percentInputs: orZero(percentInputs),
    currency,
  });
  return { ticked, amountInputs, percentInputs, draft };
}

export function toggleSplitMember(form: SplitForm, id: string): SplitForm {
  const out = form.unticked.includes(id);
  return { ...form, unticked: out ? form.unticked.filter((x) => x !== id) : [...form.unticked, id] };
}

/** Stores one typed value. The first one also keeps the values shown for everybody else. */
export function typeSplitValue(form: SplitForm, view: SplitView, id: string, text: string): SplitForm {
  if (form.mode === "amount") return { ...form, amountInputs: { ...view.amountInputs, [id]: text } };
  if (form.mode === "percent") return { ...form, percentInputs: { ...view.percentInputs, [id]: text } };
  return form;
}

/** Why the split can't be saved, or null when it is fine. */
export function splitProblem(draft: SplitDraft, currency: Currency = VND): string | null {
  const s = draft.status;
  switch (s.kind) {
    case "short":
      return vi.groupSplit.short(formatMoney(s.diff, currency));
    case "over":
      return vi.groupSplit.over(formatMoney(s.diff, currency));
    case "percentNot100":
      return s.over
        ? vi.groupSplit.percentOver(percentText(s.diffBp))
        : vi.groupSplit.percentShort(percentText(s.diffBp));
    case "noMembers":
      return vi.groupSplit.noMembers;
    case "invalidValue":
      return vi.groupSplit.invalidValue;
    default:
      return null;
  }
}
