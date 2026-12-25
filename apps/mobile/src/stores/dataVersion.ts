import { create } from "zustand";

/**
 * Bumped after any successful repository write (see `trackWrites`). Screens that stay mounted compare it with the
 * value they last loaded with, so they reload only when the data really changed.
 */
export const useDataVersion = create<{ version: number; bump: () => void }>((set) => ({
  version: 0,
  bump: () => set((s) => ({ version: s.version + 1 })),
}));
