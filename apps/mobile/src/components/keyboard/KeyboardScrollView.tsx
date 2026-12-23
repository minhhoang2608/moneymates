import { useCallback, useEffect, useImperativeHandle, useRef, type ComponentRef, type Ref } from "react";
import { Platform, ScrollView, TextInput, type ScrollViewProps } from "react-native";

import { useKeyboardInset } from "@/lib/useKeyboardInset";

type ScrollRef = ComponentRef<typeof ScrollView>;

const GAP = 12;

/**
 * Scroll view for a form above the keyboard (inside `KeyboardInsetView` or `AnimatedSheet`). Android scrolls to the
 * focused field by itself when the view gets shorter or another field gets the focus; iOS does not.
 */
export function KeyboardScrollView({
  ref,
  onScroll,
  onFocus,
  ...rest
}: ScrollViewProps & { ref?: Ref<ScrollRef | null> }) {
  const scroll = useRef<ScrollRef>(null);
  const offset = useRef(0);
  const inset = useKeyboardInset();
  useImperativeHandle<ScrollRef | null, ScrollRef | null>(ref, () => scroll.current);

  const reveal = useCallback(() => {
    if (Platform.OS !== "ios") return;
    requestAnimationFrame(() => {
      const input = TextInput.State.currentlyFocusedInput();
      const view = scroll.current?.getNativeScrollRef();
      if (!input || !view) return;
      view.measureInWindow((_x, top, _w, height) => {
        input.measureInWindow((_ix, inputTop, _iw, inputHeight) => {
          const hidden = inputTop + inputHeight + GAP - (top + height);
          if (hidden > 0) scroll.current?.scrollTo({ y: offset.current + hidden, animated: true });
        });
      });
    });
  }, []);

  useEffect(() => {
    if (inset > 0) reveal();
  }, [inset, reveal]);

  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      scrollEventThrottle={16}
      {...rest}
      ref={scroll}
      onScroll={(e) => {
        offset.current = e.nativeEvent.contentOffset.y;
        onScroll?.(e);
      }}
      onFocus={(e) => {
        if (inset > 0) reveal();
        onFocus?.(e);
      }}
    />
  );
}
