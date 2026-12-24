import { useState } from "react";
import { Keyboard, Platform, Pressable, Text, TextInput } from "react-native";
import { act, fireEvent, render, screen } from "@testing-library/react-native";

jest.mock("@/theme/ThemeProvider", () => ({ useTheme: () => require("@/theme/tokens").tokensFor("light") }));

import { KeyboardAccessoryBar } from "../KeyboardAccessoryBar";
import { useFormKeys, type FormKeyMode } from "../useFormKeys";

type Props = {
  action: () => unknown;
  validate?: () => string | null;
  lastMode?: FormKeyMode;
};

/** Keeps the instance the hook gets, so tests can spy on its focus(). */
const nodes: Record<string, { focus: () => void } | null> = {};
const track = <P extends { ref: (n: never) => void }>(id: string, props: P) => ({
  ...props,
  ref: (n: { focus: () => void } | null) => {
    nodes[id] = n;
    props.ref(n as never);
  },
});

function Harness({ action, validate, lastMode = "done-submit" }: Props) {
  const [reason, setReason] = useState("");
  const keys = useFormKeys(["a", "b", "c"], { onAction: action, validate, onInvalid: setReason });
  return (
    <>
      <TextInput testID="a" {...track("a", keys.field("a", { mode: "next" }))} />
      <TextInput testID="b" {...track("b", keys.field("b", { mode: "next", keyboardType: "number-pad" }))} />
      <TextInput testID="c" {...track("c", keys.field("c", { mode: lastMode }))} />
      <Pressable testID="save" onPress={keys.submit} />
      <Text testID="reason">{reason}</Text>
      <KeyboardAccessoryBar keys={keys} />
    </>
  );
}

const setup = (p: Props) => render(<Harness {...p} />);
const spyFocus = (id: string) => {
  const focus = jest.fn();
  (nodes[id] as { focus: () => void }).focus = focus;
  return focus;
};
const flush = () => act(async () => new Promise((r) => setTimeout(r, 5)));

describe("useFormKeys", () => {
  beforeEach(() => jest.spyOn(Keyboard, "dismiss").mockImplementation(() => undefined));
  afterEach(() => jest.restoreAllMocks());

  it("AC1: next key focuses the next field and keeps the keyboard open", async () => {
    await setup({ action: jest.fn() });
    expect(screen.getByTestId("a").props.returnKeyType).toBe("next");
    expect(screen.getByTestId("a").props.submitBehavior).toBe("submit");
    const focusB = spyFocus("b");
    await fireEvent(screen.getByTestId("a"), "submitEditing");
    expect(focusB).toHaveBeenCalledTimes(1);
    expect(Keyboard.dismiss).not.toHaveBeenCalled();
  });

  it("AC2: key and button in the same tick run the action once, then it can run again", async () => {
    let resolve: () => void = () => undefined;
    const action = jest.fn(() => new Promise<void>((r) => (resolve = r)));
    await setup({ action });
    expect(screen.getByTestId("c").props.returnKeyType).toBe("done");
    await fireEvent(screen.getByTestId("c"), "submitEditing");
    await fireEvent.press(screen.getByTestId("save"));
    await fireEvent(screen.getByTestId("c"), "submitEditing");
    expect(action).toHaveBeenCalledTimes(1);
    expect(Keyboard.dismiss).toHaveBeenCalled();
    await act(async () => resolve());
    await fireEvent.press(screen.getByTestId("save"));
    expect(action).toHaveBeenCalledTimes(2);
    await flush();
  });

  it("AC2: done-close only closes the keyboard", async () => {
    const action = jest.fn();
    await setup({ action, lastMode: "done-close" });
    await fireEvent(screen.getByTestId("c"), "submitEditing");
    expect(Keyboard.dismiss).toHaveBeenCalled();
    expect(action).not.toHaveBeenCalled();
    expect(screen.getByTestId("c").props.submitBehavior).toBe("blurAndSubmit");
  });

  it("AC3: invalid input runs nothing, shows the reason and refocuses the field", async () => {
    const action = jest.fn();
    await setup({ action, validate: () => "Thiếu tên" });
    await fireEvent(screen.getByTestId("c"), "focus");
    const focusC = spyFocus("c");
    await fireEvent(screen.getByTestId("c"), "submitEditing");
    expect(action).not.toHaveBeenCalled();
    expect(screen.getByTestId("reason").props.children).toBe("Thiếu tên");
    expect(focusC).toHaveBeenCalledTimes(1);
    expect(Keyboard.dismiss).not.toHaveBeenCalled();
  });

  it("rule 4: search mode closes the keyboard and runs no action", async () => {
    const action = jest.fn();
    await setup({ action, lastMode: "search" });
    expect(screen.getByTestId("c").props.returnKeyType).toBe("search");
    await fireEvent(screen.getByTestId("c"), "submitEditing");
    expect(action).not.toHaveBeenCalled();
    expect(Keyboard.dismiss).toHaveBeenCalled();
  });
});

describe("KeyboardAccessoryBar", () => {
  const original = Platform.OS;
  afterEach(() => {
    Platform.OS = original;
    jest.restoreAllMocks();
  });

  it("AC4 iOS: number-pad field gets the bar; Tiếp then Hoàn tất", async () => {
    Platform.OS = "ios";
    jest.spyOn(Keyboard, "dismiss").mockImplementation(() => undefined);
    const action = jest.fn();
    await setup({ action });
    expect(screen.getByTestId("b").props.inputAccessoryViewID).toBeTruthy();
    expect(screen.getByTestId("a").props.inputAccessoryViewID).toBeUndefined();

    await fireEvent(screen.getByTestId("b"), "focus");
    expect(screen.getByText("Tiếp")).toBeTruthy();
    const focusC = spyFocus("c");
    await fireEvent.press(screen.getByTestId("keyboard-accessory-next"));
    expect(focusC).toHaveBeenCalledTimes(1);

    await fireEvent(screen.getByTestId("c"), "focus");
    expect(screen.getByText("Hoàn tất")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("keyboard-accessory-done"));
    expect(action).toHaveBeenCalledTimes(1);
  });

  it("AC4 Android: renders nothing and sets no accessory id", async () => {
    Platform.OS = "android";
    await setup({ action: jest.fn() });
    expect(screen.queryByTestId("keyboard-accessory")).toBeNull();
    expect(screen.getByTestId("b").props.inputAccessoryViewID).toBeUndefined();
  });
});
