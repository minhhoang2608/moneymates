import { act, fireEvent } from "@testing-library/react-native";
import { renderRouter, screen } from "expo-router/testing-library";
import { BackHandler, Dimensions } from "react-native";

import { openTestDb } from "@/db/testing/testDb";
import { useMate } from "@/stores/mate";
import { useMateLayout } from "@/stores/mateLayout";

jest.mock("@expo-google-fonts/inter", () => ({ useFonts: () => [true, null] }));
jest.mock("@/db/DatabaseProvider", () => ({
  DatabaseProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@/db/client", () => {
  const db = new Proxy({}, { get: (_t, key) => (global.__PLUS_TEST_DB__ as never)[key] });
  return { db };
});
jest.mock("@/lib/network/useIsOnline", () => ({ useIsOnline: () => true }));
jest.mock("@/lib/permissions", () => ({
  ...jest.requireActual("@/lib/permissions"),
  ensurePermission: jest.fn(async () => true),
}));

declare global {
  var __PLUS_TEST_DB__: object;
}

const original = Dimensions.get("window");

beforeEach(() => {
  global.__PLUS_TEST_DB__ = openTestDb().db;
  useMate.getState().reset();
});
afterEach(() => {
  Dimensions.set({ window: original });
  jest.restoreAllMocks();
});

/** The real root layout: bar, + menu and Mate button together. */
async function openMenu() {
  await renderRouter("./app", { initialUrl: "/" });
  expect(await screen.findByTestId("mate-button", {}, { timeout: 5000 })).toBeTruthy();
  await fireEvent.press(screen.getByTestId("bottom-bar-plus"));
  expect(screen.getByTestId("plus-menu").props.pointerEvents).toBe("auto");
}

describe("+ menu and the Mate button (#678)", () => {
  it.each([320, 360, 390])("at %i px nothing lies over Quét QR and it opens the scan screen", async (width) => {
    Dimensions.set({ window: { ...original, width, height: 844 } });
    await openMenu();
    expect(screen.queryByTestId("mate-button")).toBeNull();
    await fireEvent.press(screen.getByTestId("plus-menu-scan"));
    expect(await screen.findByTestId("screen-scan")).toBeTruthy();
    expect(useMate.getState().open).toBe(false);
    expect(useMateLayout.getState().plusMenuOpen).toBe(false);
  });

  it.each([
    ["×", async () => void (await fireEvent.press(screen.getByTestId("bottom-bar-plus")))],
    ["the dim layer", async () => void (await fireEvent.press(screen.getByTestId("plus-menu-dim")))],
  ])("Mate comes back when the menu is closed with %s", async (_name, close) => {
    await openMenu();
    await close();
    expect(screen.getByTestId("mate-button")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("mate-button"));
    expect(useMate.getState().open).toBe(true);
  });

  it("Mate comes back after Android Back", async () => {
    const handlers: Parameters<typeof BackHandler.addEventListener>[1][] = [];
    jest.spyOn(BackHandler, "addEventListener").mockImplementation((_e, h) => {
      handlers.push(h);
      return { remove: () => handlers.splice(handlers.indexOf(h), 1) } as never;
    });
    await openMenu();
    await act(async () => void handlers.at(-1)!({} as never));
    expect(screen.getByTestId("mate-button")).toBeTruthy();
  });
});
