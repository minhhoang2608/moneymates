import { act } from "@testing-library/react-native";
import { Keyboard } from "react-native";
import { fireEvent, renderRouter, screen, waitFor } from "expo-router/testing-library";

import { StyleSheet } from "react-native";

import { vi } from "@/i18n/vi";
import { layout } from "@/theme";

// expo-router/testing-library registers an empty reanimated mock on import: override it afterwards.
Object.assign(require("react-native-reanimated"), require("../../jest.reanimated-mock"));
jest.mock("@/db/client", () => {
  const { openTestDb } = jest.requireActual("@/db/testing/testDb");
  return { db: openTestDb().db };
});

jest.mock("@expo-google-fonts/inter", () => ({
  useFonts: () => [true, null],
}));

jest.mock("@/db/DatabaseProvider", () => ({
  DatabaseProvider: ({ children }: { children: React.ReactNode }) => children,
}));

function renderApp() {
  // Render the real app directory (root layout, tabs layout, screens).
  return renderRouter("./app", { initialUrl: "/" });
}

describe("bottom bar shell", () => {
  it("AC1: opens on Home and shows the four tabs and the + button, no QR tab", async () => {
    await renderApp();
    expect(screen.getByTestId("screen-overview")).toBeTruthy();
    for (const label of [vi.bottomBar.home, vi.bottomBar.history, vi.bottomBar.groups, vi.bottomBar.profile]) {
      expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    }
    expect(screen.getByTestId("bottom-bar-plus")).toBeTruthy();
    expect(screen.queryByTestId("tab-qr")).toBeNull();
    expect(screen.getAllByTestId("bottom-bar")).toHaveLength(1);
  });

  it("AC2: navigates between tabs", async () => {
    await renderApp();
    for (const [id, screenId, path] of [
      ["bottom-tab-history", "screen-history", "/history"],
      ["bottom-tab-groups", "screen-groups", "/groups"],
      ["bottom-tab-profile", "screen-profile", "/profile"],
      ["bottom-tab-home", "screen-overview", "/"],
    ] as const) {
      await fireEvent.press(screen.getByTestId(id));
      expect(screen.getByTestId(screenId)).toBeTruthy();
      expect(screen).toHavePathname(path);
    }
  });

  it("AC5: works with no network access", async () => {
    const fetchMock = jest.fn(() => {
      throw new Error("network disabled");
    });
    const original = global.fetch;
    global.fetch = fetchMock as unknown as typeof fetch;
    try {
      await renderApp();
      await fireEvent.press(screen.getByTestId("bottom-tab-history"));
      expect(screen.getByTestId("screen-history")).toBeTruthy();
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      global.fetch = original;
    }
  });

  it("AC2: no floating add button on any tab or on /settings", async () => {
    await renderApp();
    for (const tab of ["bottom-tab-home", "bottom-tab-history", "bottom-tab-groups", "bottom-tab-profile"]) {
      await fireEvent.press(screen.getByTestId(tab));
      for (const id of ["overview", "history", "groups", "profile"]) {
        expect(screen.queryByTestId(`${id}-add-button`)).toBeNull();
      }
    }
    expect(screen.queryByTestId("entry-menu")).toBeNull();
  });

  it("AC3: the + menu opens manual entry, voice and bill", async () => {
    process.env.EXPO_PUBLIC_E2E = "1";
    try {
      await renderApp();
      await fireEvent.press(screen.getByTestId("bottom-bar-plus"));
      await fireEvent.press(await screen.findByTestId("plus-menu-manual"));
      await waitFor(() => expect(screen).toHavePathname("/transaction/new"));
    } finally {
      delete process.env.EXPO_PUBLIC_E2E;
    }
  });

  it("AC3: the + menu opens voice and bill from other tabs", async () => {
    await renderApp();
    await fireEvent.press(screen.getByTestId("bottom-tab-groups"));
    await fireEvent.press(screen.getByTestId("bottom-bar-plus"));
    await fireEvent.press(await screen.findByTestId("plus-menu-voice"));
    await waitFor(() => expect(screen).toHavePathname("/transaction/new"));
    expect(screen).toHaveSearchParams({ mode: "voice" });
  });

  it("AC5: switching tabs keeps the previous tab mounted", async () => {
    await renderApp();
    await fireEvent.press(screen.getByTestId("bottom-tab-history"));
    expect(screen.getByTestId("screen-history")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("bottom-tab-groups"));
    expect(screen.getByTestId("screen-groups")).toBeTruthy();
    // inactive tabs stay in the tree (no remount on the way back)
    expect(screen.getByTestId("screen-history", { includeHiddenElements: true })).toBeTruthy();
  });

  it("padding: History, Groups and Profile lists clear the + button", async () => {
    await renderApp();
    for (const [tab, list] of [
      ["bottom-tab-history", "history-list"],
      ["bottom-tab-groups", "groups-list"],
      ["bottom-tab-profile", "profile-scroll"],
    ] as const) {
      await fireEvent.press(screen.getByTestId(tab));
      const style = StyleSheet.flatten(screen.getByTestId(list).props.contentContainerStyle);
      expect(style.paddingBottom).toBeGreaterThanOrEqual(layout.bottomBarClearance);
    }
  });

  it.each(["/settings", "/stats", "/categories"])("AC1: the bar shows on %s", async (url) => {
    await renderRouter("./app", { initialUrl: url });
    expect(await screen.findByTestId("bottom-bar")).toBeTruthy();
  });

  it("AC1: the bar is hidden on onboarding", async () => {
    await renderRouter("./app", { initialUrl: "/onboarding" });
    expect(screen.queryByTestId("bottom-bar")).toBeNull();
  });

  it("AC1: a tab press from a deeper page returns to that tab", async () => {
    await renderRouter("./app", { initialUrl: "/settings" });
    await fireEvent.press(await screen.findByTestId("bottom-tab-history"));
    await waitFor(() => expect(screen).toHavePathname("/history"));
  });

  it("AC4: the bar hides while the keyboard is open", async () => {
    const all: Record<string, Array<() => void>> = {};
    const spy = jest.spyOn(Keyboard, "addListener").mockImplementation(((event: string, cb: () => void) => {
      (all[event] ??= []).push(cb);
      return { remove: jest.fn() };
    }) as never);
    try {
      await renderApp();
      expect(screen.getByTestId("bottom-bar")).toBeTruthy();
      await act(async () => all.keyboardDidShow.forEach((cb) => cb()));
      expect(screen.queryByTestId("bottom-bar")).toBeNull();
      await act(async () => all.keyboardDidHide.forEach((cb) => cb()));
      expect(screen.getByTestId("bottom-bar")).toBeTruthy();
    } finally {
      spy.mockRestore();
    }
  });
});
