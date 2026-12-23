import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { fireEvent, renderRouter, screen, waitFor } from "expo-router/testing-library";

import { createPreferencesRepository } from "@/db/repositories";
import type { AnyDb } from "@/db/seed";
import { openTestDb } from "@/db/testing/testDb";
import { useThemeStore } from "@/stores/theme";

jest.mock("@expo-google-fonts/inter", () => ({ useFonts: () => [true, null] }));
jest.mock("@/db/DatabaseProvider", () => ({
  DatabaseProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@/db/client", () => {
  const db = new Proxy({}, { get: (_t, key) => (global.__SET_TEST_DB__ as never)[key] });
  return { db };
});
jest.mock("expo-constants", () => ({ __esModule: true, default: { expoConfig: { version: "9.9.9" } } }));

declare global {
  var __SET_TEST_DB__: object;
}

let file: string;
beforeEach(() => {
  useThemeStore.setState({ preference: "auto", hydrated: false });
  file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "mm-theme-")), "test.db");
  global.__SET_TEST_DB__ = openTestDb(file).db;
});

it("AC4: Giao diện offers Sáng / Tối / Tự động, Tự động by default, and saves a choice", async () => {
  await renderRouter("./app", { initialUrl: "/settings" });
  await screen.findByTestId("screen-settings", {}, { timeout: 5000 });
  expect(screen.getByText("Giao diện")).toBeTruthy();
  for (const label of ["Sáng", "Tối", "Tự động"]) expect(screen.getByText(label)).toBeTruthy();
  expect(screen.getByTestId("settings-theme-auto").props.accessibilityState.checked).toBe(true);
  expect(screen.getByTestId("settings-theme-dark").props.accessibilityState.checked).toBe(false);

  await fireEvent.press(screen.getByTestId("settings-theme-dark"));
  expect(screen.getByTestId("settings-theme-dark").props.accessibilityState.checked).toBe(true);
  expect(screen.getByTestId("settings-theme-auto").props.accessibilityState.checked).toBe(false);
  const repo = createPreferencesRepository(openTestDb(file).db as unknown as AnyDb);
  await waitFor(async () => expect(await repo.getThemePreference()).toBe("dark"));
});
