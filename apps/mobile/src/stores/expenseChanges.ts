import { create } from "zustand";

/** Bumped after an expense is deleted or restored, a payment is recorded or undone, or a group's rate or currency changes, so list screens that stay mounted reload. */
export const useExpenseChanges = create<{ version: number; bump: () => void }>((set) => ({
  version: 0,
  bump: () => set((s) => ({ version: s.version + 1 })),
}));
