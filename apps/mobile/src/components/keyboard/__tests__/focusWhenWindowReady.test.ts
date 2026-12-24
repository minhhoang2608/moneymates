import { AppState, Keyboard } from "react-native";

import { focusWhenWindowReady } from "../focusWhenWindowReady";

describe("focusWhenWindowReady", () => {
  let handler: (() => void) | null;
  let remove: jest.Mock;
  beforeEach(() => {
    jest.useFakeTimers();
    handler = null;
    remove = jest.fn();
    jest.spyOn(AppState, "addEventListener").mockImplementation(((_t: string, h: () => void) => {
      handler = h;
      return { remove };
    }) as never);
  });
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it("focuses now and again when the window gets its focus back", () => {
    const input = { focus: jest.fn() };
    focusWhenWindowReady(() => input);
    expect(input.focus).toHaveBeenCalledTimes(1);
    handler?.();
    expect(input.focus).toHaveBeenCalledTimes(2);
  });

  it("focuses once more after a delay only while the keyboard is hidden", () => {
    const input = { focus: jest.fn() };
    const vis = jest.spyOn(Keyboard, "isVisible").mockReturnValue(true);
    focusWhenWindowReady(() => input);
    jest.advanceTimersByTime(500);
    expect(input.focus).toHaveBeenCalledTimes(1);
    vis.mockReturnValue(false);
    const input2 = { focus: jest.fn() };
    focusWhenWindowReady(() => input2);
    jest.advanceTimersByTime(500);
    expect(input2.focus).toHaveBeenCalledTimes(2);
  });

  it("removes the listener and timers on cancel and after the watch time", () => {
    const input = { focus: jest.fn() };
    jest.spyOn(Keyboard, "isVisible").mockReturnValue(false);
    const cancel = focusWhenWindowReady(() => input);
    cancel();
    expect(remove).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(3000);
    expect(input.focus).toHaveBeenCalledTimes(1);
    focusWhenWindowReady(() => input);
    jest.advanceTimersByTime(2000);
    expect(remove).toHaveBeenCalledTimes(2);
  });

  it("does nothing when the input is gone", () => {
    expect(() => {
      focusWhenWindowReady(() => null);
      handler?.();
      jest.advanceTimersByTime(2000);
    }).not.toThrow();
  });
});
