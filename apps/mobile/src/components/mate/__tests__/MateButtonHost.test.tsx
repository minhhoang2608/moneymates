import { act, fireEvent, render, screen } from "@testing-library/react-native";

import { AppState, StyleSheet } from "react-native";

import { useMate } from "@/stores/mate";
import { useMateLayout } from "@/stores/mateLayout";

import { MateButtonHost } from "../MateButtonHost";

let mockPath = "/";
jest.mock("expo-router", () => ({ usePathname: () => mockPath }));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 34, left: 0, right: 0 }),
}));
jest.mock("@/theme/ThemeProvider", () => ({ useTheme: () => require("@/theme/tokens").tokensFor("light") }));
jest.mock("@/lib/motion", () => ({ ...jest.requireActual("@/lib/motion"), useReduceMotion: () => mockReduce }));
let mockReduce = false;
const mockActive = jest.fn();
jest.mock("../MateRobot", () => ({
  MateRobot: (p: { active: boolean }) => {
    mockActive(p.active);
    return null;
  },
}));

afterEach(() => jest.restoreAllMocks());

beforeEach(() => {
  useMate.getState().reset();
  mockPath = "/";
  mockReduce = false;
  mockActive.mockClear();
});

const lastActive = () => mockActive.mock.calls[mockActive.mock.calls.length - 1][0];

describe("MateButtonHost", () => {
  it("opens the popup on tap", async () => {
    await render(<MateButtonHost />);
    await fireEvent.press(screen.getByTestId("mate-button"));
    expect(useMate.getState().open).toBe(true);
  });
  it.each(["/scan", "/bill", "/onboarding"])("is not rendered on %s", async (p) => {
    mockPath = p;
    await render(<MateButtonHost />);
    expect(screen.queryByTestId("mate-button")).toBeNull();
  });

  // The 84 px bar already covers the home indicator, so the safe area is not added on top of it (#661).
  it.each([
    [0, 100],
    [110, 210],
  ])("with a %i px page footer its bottom offset is %i px", async (footerOffset, bottom) => {
    useMateLayout.setState({ footerOffset });
    await render(<MateButtonHost />);
    expect(StyleSheet.flatten(screen.getByTestId("mate-button").props.style).bottom).toBe(bottom);
    useMateLayout.setState({ footerOffset: 0 });
  });

  describe("robot animation wiring", () => {
    it("animates while the app is active and the popup is closed", async () => {
      await render(<MateButtonHost />);
      expect(lastActive()).toBe(true);
    });
    it("stops when the app goes to background and resumes on active", async () => {
      let handler: (s: string) => void = () => {};
      jest.spyOn(AppState, "addEventListener").mockImplementation(((_: string, h: (s: string) => void) => {
        handler = h;
        return { remove: jest.fn() };
      }) as never);
      await render(<MateButtonHost />);
      await act(async () => handler("background"));
      expect(lastActive()).toBe(false);
      await act(async () => handler("active"));
      expect(lastActive()).toBe(true);
    });
    it("stops under reduce motion", async () => {
      mockReduce = true;
      await render(<MateButtonHost />);
      expect(lastActive()).toBe(false);
    });
    it("stops while the popup is open", async () => {
      await render(<MateButtonHost />);
      await act(async () => useMate.getState().openPopup());
      expect(lastActive()).toBe(false);
    });
  });
});
