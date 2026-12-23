import fs from "node:fs";
import path from "node:path";

import { StyleSheet } from "react-native";
import { renderRouter, screen } from "expo-router/testing-library";

import type { AnyDb } from "@/db/seed";
import { createProfileRepository } from "@/db/repositories";
import { openTestDb } from "@/db/testing/testDb";
import { mockKeyboard } from "@/testing/keyboard";

jest.mock("@expo-google-fonts/inter", () => ({ useFonts: () => [true, null] }));
jest.mock("@/db/DatabaseProvider", () => ({
  DatabaseProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@/db/client", () => {
  const db = new Proxy({}, { get: (_t, key) => (global.__KEYBOARD_TEST_DB__ as never)[key] });
  return { db };
});
jest.setTimeout(20000);

declare global {
  var __KEYBOARD_TEST_DB__: object;
}

const KEYBOARD = 300;

beforeEach(async () => {
  global.__KEYBOARD_TEST_DB__ = openTestDb().db;
  await createProfileRepository(global.__KEYBOARD_TEST_DB__ as AnyDb).getProfile();
});
afterEach(() => jest.restoreAllMocks());

describe("pages with a text field stay above the Android keyboard (#705)", () => {
  it.each([
    ["/group/edit", "screen-group-edit"],
    ["/bank-accounts", "screen-bank-accounts"],
    ["/payment-apps", "screen-payment-apps"],
    ["/backup", "screen-backup"],
    ["/history", "screen-history"],
    ["/profile", "screen-profile"],
  ])("%s", async (url, id) => {
    const keyboard = mockKeyboard("android");
    await renderRouter("./app", { initialUrl: url });
    await screen.findByTestId(id);
    const margin = () => StyleSheet.flatten(screen.getByTestId(id).props.style).marginBottom;
    expect(margin()).toBeUndefined();
    await keyboard.show(KEYBOARD);
    expect(margin()).toBe(KEYBOARD);
    await keyboard.hide();
    expect(margin()).toBeUndefined();
  });

  // It measures against its parent, so it is wrong for a sheet at the bottom, and Mate had it switched off on Android.
  it("no screen uses KeyboardAvoidingView", () => {
    const root = path.join(__dirname, "..", "..");
    const files = ["app", "src"].flatMap((dir) =>
      (fs.readdirSync(path.join(root, dir), { recursive: true }) as string[])
        .filter((f) => f.endsWith(".tsx") && !f.includes("__tests__"))
        .map((f) => path.join(root, dir, f)),
    );
    expect(files.length).toBeGreaterThan(100);
    expect(files.filter((f) => fs.readFileSync(f, "utf8").includes("KeyboardAvoidingView"))).toEqual([]);
  });
});
