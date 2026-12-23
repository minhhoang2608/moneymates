import { StyleSheet } from "react-native";
import { renderRouter, screen } from "expo-router/testing-library";

import { openTestDb } from "@/db/testing/testDb";
import { useThemeStore } from "@/stores/theme";
import { camera, darkColors, lightColors } from "@/theme/tokens";

jest.mock("@expo-google-fonts/inter", () => ({ useFonts: () => [true, null] }));
jest.mock("@/db/DatabaseProvider", () => ({
  DatabaseProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@/db/client", () => {
  const db = new Proxy({}, { get: (_t, key) => (global.__DARK_TEST_DB__ as never)[key] });
  return { db };
});

declare global {
  var __DARK_TEST_DB__: object;
}

beforeEach(() => {
  global.__DARK_TEST_DB__ = openTestDb().db;
  useThemeStore.setState({ preference: "dark", hydrated: true });
});

const THEMED: [string, string][] = [
  ["/", "screen-overview"],
  ["/groups", "screen-groups"],
  ["/history", "screen-history"],
  ["/profile", "screen-profile"],
  ["/settings", "screen-settings"],
  ["/stats", "screen-stats"],
  ["/categories", "screen-categories"],
  ["/payment-apps", "screen-payment-apps"],
  ["/bank-accounts", "screen-bank-accounts"],
  ["/group/summary", "screen-group-summary"],
  ["/group/share-summary", "screen-share-summary"],
  ["/group/missing-id", "screen-group-detail"],
  ["/transaction/missing-id", "screen-transaction-detail"],
];

const CAMERA: [string, string][] = [
  ["/scan", "screen-scan"],
  ["/bill", "screen-bill"],
];

function rootBackground(testID: string) {
  return StyleSheet.flatten(screen.getByTestId(testID).props.style).backgroundColor;
}

describe("screens render with dark tokens", () => {
  it.each(THEMED)("%s uses the dark background", async (url, testID) => {
    await renderRouter("./app", { initialUrl: url });
    await screen.findByTestId(testID, {}, { timeout: 5000 });
    const bg = rootBackground(testID);
    expect(bg).toBe(darkColors.background);
    expect(bg).not.toBe(lightColors.background);
    expect(bg).not.toBe(lightColors.surface);
  });

  it.each(CAMERA)("%s keeps the camera background", async (url, testID) => {
    await renderRouter("./app", { initialUrl: url });
    await screen.findByTestId(testID, {}, { timeout: 5000 });
    expect(rootBackground(testID)).toBe(camera.bg);
  });
});
