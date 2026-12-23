import fs from "node:fs";
import path from "node:path";

import { StyleSheet } from "react-native";
import { act, fireEvent, renderRouter, screen } from "expo-router/testing-library";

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

const sources = () => {
  const root = path.join(__dirname, "..", "..");
  return ["app", "src"].flatMap((dir) =>
    (fs.readdirSync(path.join(root, dir), { recursive: true }) as string[])
      .filter((f) => f.endsWith(".tsx") && !f.includes("__tests__"))
      .map((f) => path.join(root, dir, f)),
  );
};

type Node = ReturnType<typeof screen.getByTestId>;
/** The transform of the bar around a button; PressableScale has its own scale. */
function liftOf(button: Node) {
  for (let n: Node | null = button.parent; n; n = n.parent) {
    const transform = StyleSheet.flatten(n.props.style)?.transform as { translateY?: number }[] | undefined;
    if (transform?.some((t) => t.translateY)) return transform;
  }
  return undefined;
}

const open = async (url: string, id: string) => {
  const keyboard = mockKeyboard("android");
  await renderRouter("./app", { initialUrl: url });
  await screen.findByTestId(id);
  const margin = () => StyleSheet.flatten(screen.getByTestId(id).props.style).marginBottom;
  return { keyboard, margin };
};

describe("pages with a text field and the Android keyboard (#705)", () => {
  // The E2E run on 8598aca lost the fields of these pages after the keyboard closed: they had been made shorter.
  it.each([
    ["/group/edit", "screen-group-edit"],
    ["/payment-apps", "screen-payment-apps"],
    ["/backup", "screen-backup"],
    ["/profile", "screen-profile"],
  ])("%s keeps its height and gets room to scroll while the keyboard is open", async (url, id) => {
    const { keyboard, margin } = await open(url, id);
    expect(screen.queryByTestId("keyboard-space")).toBeNull();
    await keyboard.show(KEYBOARD);
    expect(margin()).toBeUndefined();
    expect(screen.getByTestId("keyboard-space").props.style).toEqual({ height: KEYBOARD });
    await keyboard.hide();
    expect(margin()).toBeUndefined();
    expect(screen.queryByTestId("keyboard-space")).toBeNull();
  });

  it("/history keeps its height: its search field is at the top", async () => {
    const { keyboard, margin } = await open("/history", "screen-history");
    await keyboard.show(KEYBOARD);
    expect(margin()).toBeUndefined();
  });

  it("/bank-accounts keeps its height and draws its button above the keyboard", async () => {
    const { keyboard, margin } = await open("/bank-accounts", "screen-bank-accounts");
    await act(async () => fireEvent.press(screen.getByTestId("account-add")));
    const lift = () => liftOf(screen.getByTestId("account-save"));
    expect(lift()).toBeUndefined();
    await keyboard.show(KEYBOARD);
    expect(margin()).toBeUndefined();
    expect(lift()).toEqual([{ translateY: -KEYBOARD }]);
    expect(screen.getByTestId("keyboard-space")).toBeTruthy();
    await keyboard.hide();
    expect(lift()).toBeUndefined();
    expect(screen.queryByTestId("keyboard-space")).toBeNull();
  });

  // In the E2E run on 84a45e2 only what was still made shorter lost its place after Enter.
  it("no page is made shorter by the keyboard; only the Thêm chi tiêu sheet ends above it", () => {
    const users = sources().filter((f) => fs.readFileSync(f, "utf8").includes("<KeyboardInsetView"));
    expect(users.map((f) => path.basename(f))).toEqual(["AddExpenseSheet.tsx"]);
  });

  // It measures against its parent, so it is wrong for a sheet at the bottom, and Mate had it switched off on Android.
  it("no screen uses KeyboardAvoidingView", () => {
    const files = sources();
    expect(files.length).toBeGreaterThan(100);
    expect(files.filter((f) => fs.readFileSync(f, "utf8").includes("KeyboardAvoidingView"))).toEqual([]);
  });
});
