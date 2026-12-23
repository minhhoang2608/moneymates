import { Keyboard, Text } from "react-native";
import { render, screen } from "@testing-library/react-native";

import { mockKeyboard } from "@/testing/keyboard";

import { useFooterPadding, useKeyboardInset } from "../useKeyboardInset";

jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 24, bottom: 48, left: 0, right: 0 }),
}));

function Probe() {
  return <Text testID="probe">{`${useKeyboardInset()}/${useFooterPadding(12)}`}</Text>;
}
const value = () => screen.getByTestId("probe").props.children;

afterEach(() => jest.restoreAllMocks());

describe("useKeyboardInset", () => {
  it("Android: adds the navigation bar, which the event leaves out, and goes back to 0", async () => {
    const keyboard = mockKeyboard("android");
    await render(<Probe />);
    expect(value()).toBe("0/48");
    await keyboard.show(300);
    expect(value()).toBe("348/12");
    await keyboard.show(260);
    expect(value()).toBe("308/12");
    await keyboard.hide();
    expect(value()).toBe("0/48");
  });

  it("iOS: takes the height as it is and moves with the keyboard's animation", async () => {
    const keyboard = mockKeyboard("ios");
    await render(<Probe />);
    await keyboard.show(336);
    expect(value()).toBe("336/12");
    expect(Keyboard.scheduleLayoutAnimation).toHaveBeenCalledWith(expect.objectContaining({ easing: "keyboard" }));
    await keyboard.hide();
    expect(value()).toBe("0/48");
  });

  it("starts with the height when the keyboard is already open", async () => {
    mockKeyboard("android");
    jest.spyOn(Keyboard, "isVisible").mockReturnValue(true);
    jest.spyOn(Keyboard, "metrics").mockReturnValue({ screenX: 0, screenY: 340, width: 320, height: 300 });
    await render(<Probe />);
    expect(value()).toBe("348/12");
  });

  it("ignores an event without a size and removes its listeners", async () => {
    const keyboard = mockKeyboard("android");
    await render(<Probe />);
    await keyboard.showWithoutSize();
    expect(value()).toBe("0/48");
    expect(keyboard.listeners()).toBeGreaterThan(0);
    await screen.unmount();
    expect(keyboard.listeners()).toBe(0);
  });
});
