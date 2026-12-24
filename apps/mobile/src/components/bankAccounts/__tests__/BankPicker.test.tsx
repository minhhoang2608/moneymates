import { Keyboard } from "react-native";
import { fireEvent, render, screen } from "@testing-library/react-native";

import { BankPicker } from "../BankPicker";
import { setHapticsEnabled } from "@/lib/haptics";
import { BANKS } from "@/lib/vietqr/banks";

const Haptics = jest.requireMock("expo-haptics");
jest.mock("@/theme/ThemeProvider", () => ({ useTheme: () => require("@/theme/tokens").tokensFor("light") }));

beforeEach(() => {
  jest.clearAllMocks();
  setHapticsEnabled(true);
});
afterEach(() => setHapticsEnabled(true));

describe("BankPicker haptics", () => {
  it("AC2: choosing a bank fires a selection haptic and calls onSelect", async () => {
    const onSelect = jest.fn();
    await render(<BankPicker visible onSelect={onSelect} onClose={() => {}} />);
    await fireEvent.press(screen.getByTestId(`bank-option-${BANKS[0].code}`));
    expect(Haptics.selectionAsync).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith(BANKS[0]);
  });

  it("AC4: disabled haptics stay silent", async () => {
    setHapticsEnabled(false);
    const onSelect = jest.fn();
    await render(<BankPicker visible onSelect={onSelect} onClose={() => {}} />);
    await fireEvent.press(screen.getByTestId(`bank-option-${BANKS[0].code}`));
    expect(Haptics.selectionAsync).not.toHaveBeenCalled();
    expect(onSelect).toHaveBeenCalled();
  });
});

describe("BankPicker search key", () => {
  it("AC3: Tìm closes the keyboard and keeps the filtered banks", async () => {
    const dismiss = jest.spyOn(Keyboard, "dismiss");
    const onSelect = jest.fn();
    await render(<BankPicker visible onSelect={onSelect} onClose={() => {}} />);
    const input = screen.getByTestId("bank-search");
    expect(input.props.returnKeyType).toBe("search");
    expect(input.props.submitBehavior).toBe("blurAndSubmit");
    await fireEvent.changeText(input, BANKS[0].code);
    await fireEvent(input, "submitEditing");
    expect(dismiss).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId(`bank-option-${BANKS[0].code}`)).toBeTruthy();
    expect(onSelect).not.toHaveBeenCalled();
  });
});
