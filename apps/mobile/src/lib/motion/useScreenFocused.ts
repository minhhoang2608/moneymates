import { useIsFocused } from "expo-router";

import { useAppActive } from "./useAppActive";

/**
 * False while the screen this component lives on is not focused (another tab, or covered by a stack screen or modal).
 * Outside a navigator (root hosts such as the global Mate button) there is no screen, so it is always true.
 */
export function useScreenFocused(): boolean {
  try {
    return useIsFocused();
  } catch {
    return true;
  }
}

/** Looping animations run only in the foreground and only on a focused screen. */
export function useLoopsAllowed(): boolean {
  const appActive = useAppActive();
  const focused = useScreenFocused();
  return appActive && focused;
}
