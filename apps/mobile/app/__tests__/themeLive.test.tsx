import { StyleSheet } from "react-native";
import { act, renderRouter, screen } from "expo-router/testing-library";
import { setStatusBarStyle } from "expo-status-bar";

import { openTestDb } from "@/db/testing/testDb";
import { useThemeStore } from "@/stores/theme";
import { darkColors, lightColors } from "@/theme/tokens";

jest.mock("@expo-google-fonts/inter", () => ({ useFonts: () => [true, null] }));
jest.mock("@/db/DatabaseProvider", () => ({
  DatabaseProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@/db/client", () => {
  const db = new Proxy({}, { get: (_t, key) => (global.__LIVE_TEST_DB__ as never)[key] });
  return { db };
});
jest.mock("expo-status-bar", () => ({ ...jest.requireActual("expo-status-bar"), setStatusBarStyle: jest.fn() }));

declare global {
  var __LIVE_TEST_DB__: object;
}

beforeEach(() => {
  global.__LIVE_TEST_DB__ = openTestDb().db;
  useThemeStore.setState({ preference: "light", hydrated: true });
  (setStatusBarStyle as jest.Mock).mockClear();
});

describe("real screens follow the theme live", () => {
  it("switches Settings from light to dark without remounting and syncs the status bar", async () => {
    await renderRouter("./app", { initialUrl: "/settings" });
    const node = await screen.findByTestId("screen-settings", {}, { timeout: 5000 });
    const bg = () => StyleSheet.flatten(screen.getByTestId("screen-settings").props.style).backgroundColor;
    expect(bg()).toBe(lightColors.background);
    expect(setStatusBarStyle).toHaveBeenLastCalledWith("dark");

    await act(async () => {
      useThemeStore.getState().setPreference("dark");
    });

    expect(screen.getByTestId("screen-settings")).toBe(node);
    expect(bg()).toBe(darkColors.background);
    expect(setStatusBarStyle).toHaveBeenLastCalledWith("light");
  });
});
