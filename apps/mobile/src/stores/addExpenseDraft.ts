import { create } from "zustand";

import { BILL_FIELDS, type BillField, type ParseBillResponse } from "@/api/parseBill";
import { EQUAL_SPLIT, type SplitForm } from "@/lib/group/splitForm";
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
};

type State = AddExpenseFields & {
  mode: AddExpenseMode;
  setMode: (m: AddExpenseMode) => void;
  setField: <K extends keyof AddExpenseFields>(key: K, value: AddExpenseFields[K]) => void;
  /** Fills the form from a bill and goes back to Nhập tay. What the AI could not read keeps its value. */
  applyBill: (photoUri: string, bill: ParseBillResponse, categoryId: string | null) => void;
  /** The bill could not be read: keeps the photo and the draft, says why, and goes back to Nhập tay. */
  billFailed: (photoUri: string, notice: string) => void;
  /** After "Lưu, thêm tiếp": clears the entry. The group card lives in useTargetDefault, so it stays. */
  resetKeepGroup: () => void;
  /** Edit mode: seeds every field in one update, without anything left from a bill. */
  loadForEdit: (fields: Omit<AddExpenseFields, "photoUri" | "toCheck" | "billNotice">) => void;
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
  setMode: (mode) => set({ mode }),
  setField: (key, value) =>
    set((s) => ({ [key]: value, toCheck: s.toCheck.filter((f) => f !== BILL_FIELD[key]) }) as Partial<State>),
  applyBill: (photoUri, bill, categoryId) => {
    const day = bill.date?.slice(0, 10);
    set({
      mode: "manual",
      photoUri,
      billNotice: null,
      toCheck: bill.uncertain,
      ...(bill.amount ? { amountText: String(bill.amount), amountVnd: bill.amount } : {}),
      ...(bill.shop ? { name: bill.shop } : {}),
      ...(isLocalDate(day) ? { occurredAt: localDateToDate(day) } : {}),
      ...(categoryId ? { categoryId, categoryTouched: true } : {}),
    });
  },
  billFailed: (photoUri, billNotice) =>
    set((s) => ({
      mode: "manual",
      photoUri,
      billNotice,
      // The values of an earlier bill may not fit the new photo, so all of them need a look.
      toCheck: s.photoUri && !s.billNotice ? [...BILL_FIELDS] : s.toCheck,
    })),
  resetKeepGroup: () => set({ ...empty, mode: "manual" }),
  loadForEdit: (fields) => set({ ...empty, ...fields, mode: "manual" }),
  reset: () => set({ ...empty, mode: "manual" }),
}));
