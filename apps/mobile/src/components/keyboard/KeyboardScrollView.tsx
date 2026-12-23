import { useCallback, useEffect, useImperativeHandle, useRef, type ComponentRef, type Ref } from "react";
import { Platform, ScrollView, TextInput, View, type ScrollViewProps } from "react-native";

import { useKeyboardInset } from "@/lib/useKeyboardInset";

type ScrollRef = ComponentRef<typeof ScrollView>;

const GAP = 12;
/** Time for the new content height to reach the native view; before that it can't scroll far enough. */
const LAYOUT_MS = 100;

/**
 * Scroll view for a form with text fields.
 *
 * Inside `KeyboardInsetView` or `AnimatedSheet` it gets shorter with them. Android then scrolls to the focused field by
 * itself; iOS does not.
 *
 * With `page` it keeps its height behind the keyboard and only gets that much more room to scroll at the end, so
 * nothing on the page moves or is cut off when the keyboard opens or closes. No platform scrolls to the field then.
 * `footer` is the height of a `KeyboardLift` bar that lies over the end of this view instead of below it.
 */
export function KeyboardScrollView({
  ref,
  page = false,
  footer = 0,
  onScroll,
  onFocus,
  children,
  ...rest
}: ScrollViewProps & { ref?: Ref<ScrollRef | null>; page?: boolean; footer?: number }) {
  const scroll = useRef<ScrollRef>(null);
  const offset = useRef(0);
  const inset = useKeyboardInset();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useImperativeHandle<ScrollRef | null, ScrollRef | null>(ref, () => scroll.current);

  const reveal = useCallback(() => {
    if (!page && Platform.OS !== "ios") return;
    clearTimeout(timer.current);
    timer.current = setTimeout(
      () => {
        const input = TextInput.State.currentlyFocusedInput();
        const view = scroll.current?.getNativeScrollRef();
        if (!input || !view) return;
        view.measureInWindow((_x, top, _w, height) => {
          // Whatever is below this view is lifted with the keyboard.
          const bottom = top + height - (page ? inset + footer : 0);
          input.measureInWindow((_ix, inputTop, _iw, inputHeight) => {
            const hidden = inputTop + inputHeight + GAP - bottom;
            if (hidden > 0) scroll.current?.scrollTo({ y: offset.current + hidden, animated: true });
          });
        });
      },
      page ? LAYOUT_MS : 0,
    );
  }, [footer, inset, page]);

  useEffect(() => {
    if (inset > 0) reveal();
    return () => clearTimeout(timer.current);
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
    >
      {children}
      {page && inset > 0 ? <View testID="keyboard-space" style={{ height: inset }} /> : null}
    </ScrollView>
  );
}
