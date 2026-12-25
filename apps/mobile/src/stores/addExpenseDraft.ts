import { create } from "zustand";

import { type BillField, type ParseBillResponse } from "@/api/parseBill";
import type { ExpenseBillInput } from "@/db/repositories";
import { forgetPeople, itemsFromBill, type ItemForm } from "@/lib/bill/itemSplit";
import { EQUAL_SPLIT, type SplitForm } from "@/lib/group/splitForm";
import { minorToInputText } from "@/lib/money";
import { isLocalDate, localDateToDate } from "@/lib/stats/dayPopup";

export type AddExpenseMode = "manual" | "voice" | "bill";

export type AddExpenseFields = {
  /** What the user typed on the pad (digits or shorthand); the source of `amountVnd`. */
  amountText: string;
  amountVnd: number | null;
  name: string;
  categoryId: string | null;
  /** True once the user tapped a category chip: auto-pick from the name stops. */
  categoryTouched: boolean;
  payerMemberId: string | null;
  occurredAt: Date | null;
  split: SplitForm;
  /** Photo of the bill, still in the cache; saving copies it to the app. */
  photoUri: string | null;
  /** Filled by the AI but not sure: shown with "Kiểm tra lại" until the user edits the field. */
  toCheck: BillField[];
  /** Why the bill could not be read. */
  billNotice: string | null;
  /** "Chia theo món" as the user left it, also while it is not used yet. */
  items: ItemForm | null;
  /** The item list behind the current split, saved with the expense; null when it is not split by item. */
  itemBill: ExpenseBillInput | null;
  /** The sentence of the Voice tab. It survives a mode or group change; the review shows whenever it is not empty. */
  voiceText: string;
  /** Asked when the bill is in another currency than the group's; the amount stays empty until the user types it. */
  billQuestion: string | null;
  /** Fields whose current value was written by a bill read (not typed by hand); a new photo clears them. */
  fromBill: BillField[];
};

type State = AddExpenseFields & {
  mode: AddExpenseMode;
  /** Photo to read again: a one-off command for the Bill tab, not part of the draft. */
  billReread: string | null;
  /** "Đọc lại": opens the Bill tab and sends the same photo again. Typed fields stay. No-op without a photo. */
  rereadBill: () => void;
  setMode: (m: AddExpenseMode) => void;
  setField: <K extends keyof AddExpenseFields>(key: K, value: AddExpenseFields[K]) => void;
  /** A split the user chose: with `itemBill` when it comes from the items, which replaces or drops an earlier one. */
  setSplit: (split: SplitForm, itemBill?: ExpenseBillInput | null) => void;
  /** Another group has other people: the split starts over, the items keep their names and prices. */
  groupChanged: () => void;
  /** Fills the form from a bill and goes back to Nhập tay. What the AI could not read keeps its value. */
  applyBill: (
    photoUri: string,
    bill: ParseBillResponse,
    categoryId: string | null,
    currency?: { minorDigits: number },
    question?: string | null,
  ) => void;
  /** A different photo is about to be read: clears what bill A wrote, keeps what the user typed. */
  newBillPhoto: (uri: string) => void;
  /** The bill could not be read: keeps the photo and the draft, says why, and goes back to Nhập tay. */
  billFailed: (photoUri: string, notice: string) => void;
  /** After "Lưu, thêm tiếp": clears the entry. The group card lives in useTargetDefault, so it stays. */
  resetKeepGroup: () => void;
  /** Edit mode: seeds the form in one update, without anything left from an earlier entry. */
  loadForEdit: (fields: Partial<AddExpenseFields>) => void;
  reset: () => void;
};

const empty: AddExpenseFields = {
  amountText: "",
  amountVnd: null,
  name: "",
  categoryId: null,
  categoryTouched: false,
  payerMemberId: null,
  occurredAt: null,
  split: EQUAL_SPLIT,
  photoUri: null,
  toCheck: [],
  billNotice: null,
  items: null,
  itemBill: null,
  voiceText: "",
  billQuestion: null,
  fromBill: [],
};

/** Which bill field an edit settles. */
const BILL_FIELD: Partial<Record<keyof AddExpenseFields, BillField>> = {
  amountText: "amount",
  name: "shop",
  occurredAt: "date",
  categoryId: "category",
};

export const useAddExpenseDraft = create<State>((set) => ({
  ...empty,
  mode: "manual",
  billReread: null,
  rereadBill: () => set((s) => (s.photoUri ? { mode: "bill", billReread: s.photoUri } : {})),
  setMode: (mode) => set({ mode }),
  setField: (key, value) =>
    set(
      (s) =>
        ({
          [key]: value,
          toCheck: s.toCheck.filter((f) => f !== BILL_FIELD[key]),
          fromBill: s.fromBill.filter((f) => f !== BILL_FIELD[key]),
          ...(key === "amountText" ? { billQuestion: null } : {}),
        }) as Partial<State>,
    ),
  setSplit: (split, itemBill = null) => set({ split, itemBill }),
  groupChanged: () => set((s) => ({ split: EQUAL_SPLIT, itemBill: null, items: s.items && forgetPeople(s.items) })),
  applyBill: (photoUri, bill, categoryId, currency, question = null) => {
    const day = bill.date?.slice(0, 10);
    set((s) => {
      const wrote: BillField[] = [];
      if (!question && bill.amount) wrote.push("amount");
      if (bill.shop) wrote.push("shop");
      if (isLocalDate(day)) wrote.push("date");
      if (categoryId) wrote.push("category");
      return {
        fromBill: [...s.fromBill.filter((f) => !wrote.includes(f)), ...wrote],
        mode: "manual",
        photoUri,
        billNotice: null,
        billQuestion: question,
        items: question ? null : itemsFromBill(bill),
        // The items of the previous photo no longer explain the split.
        ...(s.itemBill ? { split: EQUAL_SPLIT, itemBill: null } : {}),
        toCheck: question ? ["amount"] : bill.uncertain,
        ...(question
          ? { amountText: "", amountVnd: null }
          : bill.amount
            ? { amountText: minorToInputText(bill.amount, currency?.minorDigits ?? 0), amountVnd: bill.amount }
            : {}),
        ...(bill.shop ? { name: bill.shop } : {}),
        ...(isLocalDate(day) ? { occurredAt: localDateToDate(day) } : {}),
        ...(categoryId ? { categoryId, categoryTouched: true } : {}),
      };
    });
  },
  newBillPhoto: (uri) =>
    set((s) => {
      if (uri === s.photoUri) return {};
      const from = new Set(s.fromBill);
      return {
        ...(from.has("amount") ? { amountText: "", amountVnd: null } : {}),
        ...(from.has("shop") ? { name: "" } : {}),
        ...(from.has("date") ? { occurredAt: null } : {}),
        ...(from.has("category") ? { categoryId: null, categoryTouched: false } : {}),
        items: null,
        ...(s.itemBill ? { split: EQUAL_SPLIT, itemBill: null } : {}),
        toCheck: [],
        billNotice: null,
        billQuestion: null,
        fromBill: [],
      };
    }),
  billFailed: (photoUri, billNotice) =>
    set(() => ({
      mode: "manual",
      photoUri,
      billNotice,
      billQuestion: null,
    })),
  resetKeepGroup: () => set({ ...empty, mode: "manual", billReread: null }),
  loadForEdit: (fields) => set({ ...empty, ...fields, mode: "manual", billReread: null }),
  reset: () => set({ ...empty, mode: "manual", billReread: null }),
}));

/** The fields the user fills in, to tell whether a form was changed. The group card alone does not count. */
export type DraftSnapshot = Pick<
  AddExpenseFields,
  | "amountText"
  | "name"
  | "categoryTouched"
  | "categoryId"
  | "payerMemberId"
  | "occurredAt"
  | "split"
  | "photoUri"
  | "itemBill"
  | "voiceText"
>;

export function draftSnapshot(f: DraftSnapshot): DraftSnapshot {
  return {
    amountText: f.amountText,
    name: f.name,
    categoryTouched: f.categoryTouched,
    categoryId: f.categoryId,
    payerMemberId: f.payerMemberId,
    occurredAt: f.occurredAt,
    split: f.split,
    photoUri: f.photoUri,
    itemBill: f.itemBill,
    voiceText: f.voiceText,
  };
}

/** True when `now` differs from `base`. Dates compare by time, the rest by value or identity. */
export function draftChanged(base: DraftSnapshot, now: DraftSnapshot): boolean {
  return (
    base.amountText !== now.amountText ||
    base.name !== now.name ||
    base.categoryTouched !== now.categoryTouched ||
    base.categoryId !== now.categoryId ||
    base.payerMemberId !== now.payerMemberId ||
    (base.occurredAt?.getTime() ?? null) !== (now.occurredAt?.getTime() ?? null) ||
    base.split !== now.split ||
    base.photoUri !== now.photoUri ||
    base.itemBill !== now.itemBill ||
    base.voiceText !== now.voiceText
  );
}
