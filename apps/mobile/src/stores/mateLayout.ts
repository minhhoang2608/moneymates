import { create } from "zustand";

/** Height of a fixed page footer the Mate button must sit above (0 when the page has none). */
export const useMateFooterOffset = create<{ offset: number; setOffset: (n: number) => void }>((set) => ({
  offset: 0,
  setOffset: (offset) => set({ offset }),
}));
