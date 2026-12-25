import { AppState, Keyboard } from "react-native";

type Focusable = { focus: () => void; blur?: () => void; isFocused?: () => boolean } | null | undefined;

const WATCH_MS = 1500;
const RETRY_MS = [400, 1000];

/**
 * Opens the keyboard on an input right after the system file picker closed. Android ignores a keyboard request
 * while the app window has no focus, yet the input still counts as focused, so a later plain focus() does nothing.
 * So: wait until the app is active again, then request the keyboard; if the input is focused but the keyboard is
 * hidden, blur() first and focus() again. Also request on the window "focus" event (Android) and retry shortly
 * after. The watch time starts once the app is active, so a long stay in the picker doesn't use it up.
 * Returns a cancel function.
 */
export function focusWhenWindowReady(getInput: () => Focusable): () => void {
  let done = false;
  let started = false;
  const timers: ReturnType<typeof setTimeout>[] = [];
  const subs: { remove: () => void }[] = [];

  function requestKeyboard() {
    if (done || Keyboard.isVisible()) return;
    const input = getInput();
    if (!input) return;
    if (input.isFocused?.()) input.blur?.();
    input.focus();
  }

  function cancel() {
    if (done) return;
    done = true;
    subs.forEach((s) => s.remove());
    timers.forEach(clearTimeout);
  }

  function start() {
    if (started || done) return;
    started = true;
    requestKeyboard();
    subs.push(AppState.addEventListener("focus" as never, requestKeyboard as never));
    subs.push(Keyboard.addListener("keyboardDidShow", cancel));
    for (const ms of RETRY_MS) timers.push(setTimeout(requestKeyboard, ms));
    timers.push(setTimeout(cancel, WATCH_MS));
  }

  const appState = AppState.currentState as string | undefined;
  if (appState !== "background" && appState !== "inactive") {
    start();
  } else {
    const sub = AppState.addEventListener("change", (state) => {
      if (state !== "active") return;
      sub.remove();
      subs.splice(subs.indexOf(sub), 1);
      start();
    });
    subs.push(sub);
  }
  return cancel;
}
