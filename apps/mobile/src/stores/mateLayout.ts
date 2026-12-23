import { useCallback, useRef, useState } from "react";
import type { LayoutChangeEvent } from "react-native";
import { useFocusEffect } from "expo-router";
import { create } from "zustand";

type State = {
  /** Height of a fixed footer on the focused page; the Mate button sits above it. */
  footerOffset: number;
  /** Which page set the offset, so a blurring page never clears the offset of the page that just took focus. */
  owner: symbol | null;
  /** The "+" menu is open: it dims the whole page, so the Mate button is not shown over it. */
  plusMenuOpen: boolean;
  setPlusMenuOpen: (open: boolean) => void;
  claim: (owner: symbol, n: number) => void;
  release: (owner: symbol) => void;
};

export const useMateLayout = create<State>((set, get) => ({
  footerOffset: 0,
  owner: null,
  plusMenuOpen: false,
  setPlusMenuOpen: (plusMenuOpen) => set({ plusMenuOpen }),
  claim: (owner, footerOffset) => set({ owner, footerOffset }),
  release: (owner) => {
    if (get().owner === owner) set({ owner: null, footerOffset: 0 });
  },
}));

/**
 * For pages with a fixed footer. Returns an `onLayout` handler for the footer. The page owns the offset only while
 * it is focused: it is applied on focus (re-applying the stored height) and reset on blur, because expo-router
 * stacks keep the screen below mounted.
 *
 * Pass `shown: false` while a page that only sometimes has a footer renders without it, so Mate drops back down.
 */
export function useMateFooter(shown = true): (e: LayoutChangeEvent) => void {
  const owner = useRef(Symbol("mate-footer")).current;
  const [measured, setMeasured] = useState(0);
  const height = shown ? measured : 0;
  useFocusEffect(
    useCallback(() => {
      useMateLayout.getState().claim(owner, height);
      return () => {
        useMateLayout.getState().release(owner);
      };
    }, [owner, height]),
  );
  return useCallback((e: LayoutChangeEvent) => setMeasured(e.nativeEvent.layout.height), []);
}
