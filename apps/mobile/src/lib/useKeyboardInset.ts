import { useEffect, useState } from "react";
import { Keyboard, Platform, type KeyboardEvent } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/**
 * How much of the window's bottom the soft keyboard covers; 0 while it is closed. The app draws edge to edge, so
 * Android does not resize the window for the keyboard and every page and sheet has to make the room itself.
 */
export function useKeyboardInset(): number {
  const { bottom } = useSafeAreaInsets();
  const [height, setHeight] = useState(() => (Keyboard.isVisible() ? (Keyboard.metrics()?.height ?? 0) : 0));
  useEffect(() => {
    const ios = Platform.OS === "ios";
    const show = Keyboard.addListener(ios ? "keyboardWillShow" : "keyboardDidShow", (e?: KeyboardEvent) => {
      if (ios && e) Keyboard.scheduleLayoutAnimation(e);
      setHeight(e?.endCoordinates?.height ?? 0);
    });
    const hide = Keyboard.addListener(ios ? "keyboardWillHide" : "keyboardDidHide", (e?: KeyboardEvent) => {
      if (ios && e) Keyboard.scheduleLayoutAnimation(e);
      setHeight(0);
    });
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  if (height <= 0) return 0;
  // Android leaves the navigation bar out of the height.
  return Platform.OS === "android" ? height + bottom : height;
}

/** Bottom padding of a footer: the safe area is behind the keyboard while that is open. */
export function useFooterPadding(min: number): number {
  const { bottom } = useSafeAreaInsets();
  return useKeyboardInset() > 0 ? min : Math.max(bottom, min);
}
