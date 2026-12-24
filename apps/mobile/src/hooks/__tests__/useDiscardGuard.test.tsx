import { act, fireEvent, render, screen } from "@testing-library/react-native";

import { useDiscardGuard } from "@/hooks/useDiscardGuard";

jest.mock("@/theme/ThemeProvider", () => ({ useTheme: () => require("@/theme/tokens").tokensFor("light") }));
jest.mock("@/lib/motion/useReduceMotion", () => ({ useReduceMotion: jest.fn(() => true) }));
jest.mock("@/e2e/isE2E", () => ({ isE2E: jest.fn(() => false) }));

const mockRepeat = jest.fn();
let mockReturnsFn = true;
let mockOnBlocked: ((e: { repeat: () => void }) => void) | undefined;
jest.mock("expo-router", () => ({
  usePreventRemove: (_prevent: boolean, cb: (e: { repeat: () => void }) => void) => {
    mockOnBlocked = cb;
    return mockReturnsFn ? () => {} : undefined;
  },
}));

function Screen() {
  const { popup } = useDiscardGuard(true);
  return popup;
}

const flush = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 50));
  });

describe("useDiscardGuard (#760)", () => {
  beforeEach(() => mockRepeat.mockClear());

  it("repeats the blocked close only after the popup is gone, exactly once", async () => {
    await render(<Screen />);
    await act(async () => mockOnBlocked?.({ repeat: mockRepeat }));
    await fireEvent.press(await screen.findByTestId("discard-popup-confirm"));
    expect(mockRepeat).not.toHaveBeenCalled();
    await flush();
    expect(mockRepeat).toHaveBeenCalledTimes(1);
    await flush();
    expect(mockRepeat).toHaveBeenCalledTimes(1);
  });

  it("Bỏ does not throw when usePreventRemove returns void", async () => {
    mockReturnsFn = false;
    try {
      await render(<Screen />);
      await act(async () => mockOnBlocked?.({ repeat: mockRepeat }));
      await fireEvent.press(await screen.findByTestId("discard-popup-confirm"));
      await flush();
      expect(mockRepeat).toHaveBeenCalledTimes(1);
    } finally {
      mockReturnsFn = true;
    }
  });

  it("Ở lại never repeats the close", async () => {
    await render(<Screen />);
    await act(async () => mockOnBlocked?.({ repeat: mockRepeat }));
    await fireEvent.press(await screen.findByTestId("discard-popup-cancel"));
    await flush();
    expect(mockRepeat).not.toHaveBeenCalled();
  });
});
