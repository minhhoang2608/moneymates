import { AppState, Keyboard } from "react-native";

type Focusable = { focus: () => void } | null | undefined;

const WATCH_MS = 1500;
const FALLBACK_MS = 400;

/**
 * Focuses an input right after the system file picker closed. Android ignores the keyboard request while the app
 * window has no focus yet, so this focuses now, again when the window gets its focus back (AppState "focus"), and
 * once more after a short delay if the keyboard still isn't visible. Returns a cancel function.
 */
export function focusWhenWindowReady(getInput: () => Focusable): () => void {
  const focus = () => getInput()?.focus();
  focus();

  let done = false;
  const sub = AppState.addEventListener("focus" as never, focus as never);
  const fallback = setTimeout(() => {
    if (!Keyboard.isVisible()) focus();
  }, FALLBACK_MS);
  const stop = setTimeout(() => cancel(), WATCH_MS);

  function cancel() {
    if (done) return;
    done = true;
    sub.remove();
    clearTimeout(fallback);
    clearTimeout(stop);
  }
  return cancel;
}
