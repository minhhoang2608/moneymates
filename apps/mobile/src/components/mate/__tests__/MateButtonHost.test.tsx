import { fireEvent, render, screen } from "@testing-library/react-native";

import { useMate } from "@/stores/mate";

import { MateButtonHost } from "../MateButtonHost";

let mockPath = "/";
jest.mock("expo-router", () => ({ usePathname: () => mockPath }));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock("@/theme/ThemeProvider", () => ({ useTheme: () => require("@/theme/tokens").tokensFor("light") }));
jest.mock("@/lib/motion", () => ({ ...jest.requireActual("@/lib/motion"), useReduceMotion: () => false }));

beforeEach(() => {
  useMate.getState().reset();
  mockPath = "/";
});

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
});
