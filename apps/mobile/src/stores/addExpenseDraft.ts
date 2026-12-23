import { create } from "zustand";

import { EQUAL_SPLIT, type SplitForm } from "@/lib/group/splitForm";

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
};

type State = AddExpenseFields & {
  mode: AddExpenseMode;
  setMode: (m: AddExpenseMode) => void;
  setField: <K extends keyof AddExpenseFields>(key: K, value: AddExpenseFields[K]) => void;
  /** After "Lưu, thêm tiếp": clears the entry. The group card lives in useTargetDefault, so it stays. */
  resetKeepGroup: () => void;
  /** Edit mode: seeds every field in one update. */
  loadForEdit: (fields: AddExpenseFields) => void;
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
};

export const useAddExpenseDraft = create<State>((set) => ({
  ...empty,
  mode: "manual",
  setMode: (mode) => set({ mode }),
  setField: (key, value) => set({ [key]: value } as Partial<State>),
  resetKeepGroup: () => set({ ...empty, mode: "manual" }),
  loadForEdit: (fields) => set({ ...fields, mode: "manual" }),
  reset: () => set({ ...empty, mode: "manual" }),
}));
