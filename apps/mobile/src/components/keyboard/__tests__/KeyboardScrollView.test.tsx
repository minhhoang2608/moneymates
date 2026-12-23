import { ScrollView, StyleSheet, TextInput } from "react-native";
import { act, fireEvent, render, screen } from "@testing-library/react-native";

import { mockKeyboard } from "@/testing/keyboard";

import { KeyboardInsetView } from "../KeyboardInsetView";
import { KeyboardScrollView } from "../KeyboardScrollView";

const SCROLL_TOP = 100;
const SCROLL_HEIGHT = 200;
type Measure = (cb: (x: number, y: number, w: number, h: number) => void) => void;

/** The scroll view shows y 100 to 300; the focused input is 40 high and starts at `inputTop`. */
function layOut(inputTop: number) {
  const scrollTo = jest.fn();
  const methods = ScrollView.prototype as unknown as Record<string, () => unknown>;
  const scrollNode: { measureInWindow: Measure } = {
    measureInWindow: (cb) => cb(0, SCROLL_TOP, 320, SCROLL_HEIGHT),
  };
  jest.spyOn(methods, "getNativeScrollRef").mockReturnValue(scrollNode);
  jest.spyOn(methods, "scrollTo").mockImplementation(scrollTo);
  const input: { measureInWindow: Measure } = { measureInWindow: (cb) => cb(0, inputTop, 280, 40) };
  jest.spyOn(TextInput.State, "currentlyFocusedInput").mockReturnValue(input as never);
  return scrollTo;
}
const nextFrame = () => act(async () => new Promise((r) => setTimeout(r, 40)));
const form = (
  <KeyboardInsetView testID="page">
    <KeyboardScrollView testID="scroll">
      <TextInput testID="field" />
    </KeyboardScrollView>
  </KeyboardInsetView>
);

afterEach(() => jest.restoreAllMocks());

describe("KeyboardInsetView", () => {
  it("ends above the keyboard and gets its full height back", async () => {
    const keyboard = mockKeyboard("android");
    await render(form);
    const margin = () => StyleSheet.flatten(screen.getByTestId("page").props.style)?.marginBottom;
    expect(margin()).toBeUndefined();
    await keyboard.show(300);
    expect(margin()).toBe(300);
    await keyboard.hide();
    expect(margin()).toBeUndefined();
  });

  it("does nothing while it is off", async () => {
    const keyboard = mockKeyboard("android");
    await render(<KeyboardInsetView enabled={false} testID="page" />);
    await keyboard.show(300);
    expect(StyleSheet.flatten(screen.getByTestId("page").props.style)?.marginBottom).toBeUndefined();
  });
});

describe("KeyboardScrollView", () => {
  it("iOS: scrolls a covered field into view, counting what is already scrolled", async () => {
    const keyboard = mockKeyboard("ios");
    const scrollTo = layOut(350);
    await render(form);
    await fireEvent(screen.getByTestId("scroll"), "scroll", { nativeEvent: { contentOffset: { y: 30 } } });
    await keyboard.show(300);
    await nextFrame();
    // The field ends at 390 and needs 12 of room; the view ends at 300.
    expect(scrollTo).toHaveBeenLastCalledWith({ y: 30 + 102, animated: true });
  });

  it("iOS: scrolls again when the next field gets the focus with the keyboard open", async () => {
    const keyboard = mockKeyboard("ios");
    const scrollTo = layOut(120);
    await render(form);
    await keyboard.show(300);
    await nextFrame();
    expect(scrollTo).not.toHaveBeenCalled();
    jest.spyOn(TextInput.State, "currentlyFocusedInput").mockReturnValue({
      measureInWindow: ((cb) => cb(0, 290, 280, 40)) as Measure,
    } as never);
    await fireEvent(screen.getByTestId("scroll"), "focus", {});
    await nextFrame();
    expect(scrollTo).toHaveBeenLastCalledWith({ y: 42, animated: true });
  });

  it("Android: leaves the scrolling to the system", async () => {
    const keyboard = mockKeyboard("android");
    const scrollTo = layOut(350);
    await render(form);
    await keyboard.show(300);
    await nextFrame();
    expect(scrollTo).not.toHaveBeenCalled();
  });
});
