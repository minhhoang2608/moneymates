import { useEffect } from "react";
import { create } from "zustand";

type State = {
  /** Height of a fixed footer on the current page; the Mate button sits above it. */
  footerOffset: number;
  setFooterOffset: (n: number) => void;
};

export const useMateLayout = create<State>((set) => ({
  footerOffset: 0,
  setFooterOffset: (footerOffset) => set({ footerOffset }),
}));

/** Pages with a fixed footer call this in an effect and clear it on unmount. */
export function setMateFooterOffset(n: number): void {
  useMateLayout.getState().setFooterOffset(n);
}

/** Clears the footer offset when the page that set it goes away. */
export function useClearMateFooterOnUnmount(): void {
  useEffect(() => () => setMateFooterOffset(0), []);
}
