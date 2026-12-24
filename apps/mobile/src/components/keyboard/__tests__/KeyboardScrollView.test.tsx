import { ScrollView, StyleSheet, TextInput } from "react-native";
import { act, fireEvent, render, screen } from "@testing-library/react-native";

import { mockKeyboard } from "@/testing/keyboard";

import { KeyboardInsetView } from "../KeyboardInsetView";
import { KeyboardLift } from "../KeyboardLift";
import { KeyboardScrollView } from "../KeyboardScrollView";

const SCROLL_TOP = 100;
const SCROLL_HEIGHT = 200;
type Measure = (cb: (x: number, y: number, w: number, h: number) => void) => void;

/** The scroll view shows y 100 to 300; the focused input is 40 high and starts at `inputTop`. */
function layOut(inputTop: number, height = SCROLL_HEIGHT) {
  const scrollTo = jest.fn();
  const methods = ScrollView.prototype as unknown as Record<string, () => unknown>;
  const scrollNode: { measureInWindow: Measure } = {
    measureInWindow: (cb) => cb(0, SCROLL_TOP, 320, height),
  };
  jest.spyOn(methods, "getNativeScrollRef").mockReturnValue(scrollNode);
  jest.spyOn(methods, "scrollTo").mockImplementation(scrollTo);
  const input: { measureInWindow: Measure } = { measureInWindow: (cb) => cb(0, inputTop, 280, 40) };
  jest.spyOn(TextInput.State, "currentlyFocusedInput").mockReturnValue(input as never);
  return scrollTo;
}
const nextFrame = (ms = 40) => act(async () => new Promise((r) => setTimeout(r, ms)));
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

describe("KeyboardLift", () => {
  it("is drawn above the keyboard without changing its layout, and comes back", async () => {
    const keyboard = mockKeyboard("android");
    await render(<KeyboardLift below={36} testID="bar" style={{ height: 68 }} />);
    const style = () => StyleSheet.flatten(screen.getByTestId("bar").props.style);
    await keyboard.show(300);
    expect(style()).toEqual({ height: 68, transform: [{ translateY: -264 }] });
    await keyboard.hide();
    expect(style()).toEqual({ height: 68 });
  });

  it("keeps one native view while the keyboard opens and closes", async () => {
    const keyboard = mockKeyboard("android");
    await render(<KeyboardLift testID="bar" collapsable />);
    const collapsable = () => screen.getByTestId("bar").props.collapsable;
    expect(collapsable()).toBe(false);
    await keyboard.show(300);
    expect(collapsable()).toBe(false);
    await keyboard.hide();
    expect(collapsable()).toBe(false);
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

  describe.each(["android", "ios"] as const)("page on %s", (os) => {
    // The page ends at 1334, the bottom of the window.
    const page = (
      <KeyboardScrollView page testID="scroll">
        <TextInput testID="field" />
      </KeyboardScrollView>
    );
    async function openWith(inputTop: number) {
      const keyboard = mockKeyboard(os);
      const scrollTo = layOut(inputTop, 1234);
      await render(page);
      await keyboard.show(300);
      await nextFrame(160);
      return { keyboard, scrollTo };
    }

    it("scrolls a field behind the keyboard to just above it", async () => {
      const { scrollTo } = await openWith(1100);
      // The keyboard starts at 1034; the field ends at 1140 and needs 12 of room.
      expect(scrollTo).toHaveBeenLastCalledWith({ y: 118, animated: true });
    });

    it("keeps the field above a bar that is lifted over the view too", async () => {
      const keyboard = mockKeyboard(os);
      const scrollTo = layOut(1100, 1234);
      await render(
        <KeyboardScrollView page footer={90} testID="scroll">
          <TextInput testID="field" />
        </KeyboardScrollView>,
      );
      await keyboard.show(300);
      await nextFrame(160);
      expect(scrollTo).toHaveBeenLastCalledWith({ y: 118 + 90, animated: true });
    });

    it("leaves a visible field where it is, and has no space left after the keyboard closes", async () => {
      const { keyboard, scrollTo } = await openWith(900);
      expect(scrollTo).not.toHaveBeenCalled();
      expect(screen.getByTestId("keyboard-space").props.style).toEqual({ height: 300 });
      await keyboard.hide();
      expect(screen.queryByTestId("keyboard-space")).toBeNull();
    });
  });
});
