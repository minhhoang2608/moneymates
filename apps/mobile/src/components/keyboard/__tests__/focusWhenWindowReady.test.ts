import { AppState, Keyboard } from "react-native";

import { focusWhenWindowReady } from "../focusWhenWindowReady";

type Handler = (arg?: unknown) => void;

describe("focusWhenWindowReady", () => {
  let handlers: Record<string, Handler>;
  let removed: string[];
  let windowHasFocus: boolean;
  let keyboardVisible: boolean;
  let focused: boolean;
  let input: { focus: jest.Mock; blur: jest.Mock; isFocused: jest.Mock };

  beforeEach(() => {
    jest.useFakeTimers();
    handlers = {};
    removed = [];
    windowHasFocus = true;
    keyboardVisible = false;
    focused = false;
    // focus() on a focused input does nothing; on a blurred one it opens the keyboard only if the window has focus.
    input = {
      focus: jest.fn(() => {
        if (focused) return;
        focused = true;
        if (windowHasFocus) keyboardVisible = true;
      }),
      blur: jest.fn(() => {
        focused = false;
        keyboardVisible = false;
      }),
      isFocused: jest.fn(() => focused),
    };
    jest.spyOn(AppState, "addEventListener").mockImplementation(((t: string, h: Handler) => {
      handlers[t] = h;
      return { remove: () => removed.push(t) };
    }) as never);
    jest.spyOn(Keyboard, "addListener").mockImplementation(((t: string, h: Handler) => {
      handlers[t] = h;
      return { remove: () => removed.push(t) };
    }) as never);
    jest.spyOn(Keyboard, "isVisible").mockImplementation(() => keyboardVisible);
    (AppState as { currentState: string }).currentState = "active";
  });
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it("focuses now when the app is active", () => {
    focusWhenWindowReady(() => input);
    expect(input.focus).toHaveBeenCalledTimes(1);
    expect(keyboardVisible).toBe(true);
  });

  it("blurs and focuses again when the input is focused but the keyboard is hidden", () => {
    focused = true;
    keyboardVisible = false;
    focusWhenWindowReady(() => input);
    expect(input.blur).toHaveBeenCalledTimes(1);
    expect(input.focus).toHaveBeenCalledTimes(1);
    expect(keyboardVisible).toBe(true);
  });

  it("recovers when the first request was ignored because the window had no focus", () => {
    windowHasFocus = false;
    focusWhenWindowReady(() => input);
    expect(focused).toBe(true);
    expect(keyboardVisible).toBe(false);
    windowHasFocus = true;
    handlers.focus();
    expect(keyboardVisible).toBe(true);
  });

  it("recovers on the fallback retry too", () => {
    windowHasFocus = false;
    focusWhenWindowReady(() => input);
    windowHasFocus = true;
    jest.advanceTimersByTime(450);
    expect(keyboardVisible).toBe(true);
  });

  it("waits for the app to be active and ignores a long stay in the picker", () => {
    (AppState as { currentState: string }).currentState = "background";
    focusWhenWindowReady(() => input);
    expect(input.focus).not.toHaveBeenCalled();
    jest.advanceTimersByTime(35000);
    expect(input.focus).not.toHaveBeenCalled();
    windowHasFocus = false;
    handlers.change("active");
    expect(keyboardVisible).toBe(false);
    windowHasFocus = true;
    handlers.focus();
    expect(keyboardVisible).toBe(true);
  });

  it("does not touch the input while the keyboard is visible", () => {
    keyboardVisible = true;
    focusWhenWindowReady(() => input);
    jest.advanceTimersByTime(2000);
    expect(input.focus).not.toHaveBeenCalled();
    expect(input.blur).not.toHaveBeenCalled();
  });

  it("stops retrying once the keyboard shows", () => {
    windowHasFocus = false;
    focusWhenWindowReady(() => input);
    handlers.keyboardDidShow();
    expect(removed).toEqual(expect.arrayContaining(["focus", "keyboardDidShow"]));
    const calls = input.focus.mock.calls.length;
    jest.advanceTimersByTime(2000);
    expect(input.focus).toHaveBeenCalledTimes(calls);
  });

  it("removes listeners and timers on cancel and after the watch time", () => {
    const cancel = focusWhenWindowReady(() => input);
    cancel();
    expect(removed).toEqual(expect.arrayContaining(["focus", "keyboardDidShow"]));
    keyboardVisible = false;
    jest.advanceTimersByTime(3000);
    expect(input.focus).toHaveBeenCalledTimes(1);
    removed = [];
    focusWhenWindowReady(() => input);
    jest.advanceTimersByTime(2000);
    expect(removed).toEqual(expect.arrayContaining(["focus", "keyboardDidShow"]));
  });

  it("cancel before the app is active removes the change listener", () => {
    (AppState as { currentState: string }).currentState = "background";
    const cancel = focusWhenWindowReady(() => input);
    cancel();
    expect(removed).toEqual(["change"]);
  });

  it("does nothing when the input is gone", () => {
    expect(() => {
      focusWhenWindowReady(() => null);
      handlers.focus?.();
      jest.advanceTimersByTime(2000);
    }).not.toThrow();
  });
});
