import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { StyleSheet } from "react-native";
import { router } from "expo-router";
import * as safeArea from "react-native-safe-area-context";
import { act, fireEvent, renderRouter, screen, waitFor, within } from "expo-router/testing-library";

import { pickAvatar } from "@/components/AvatarPicker";
import { createBankAccountRepository, createProfileRepository } from "@/db/repositories";
import type { AnyDb } from "@/db/seed";
import { openTestDb } from "@/db/testing/testDb";
import { vi } from "@/i18n/vi";
import { useThemeStore } from "@/stores/theme";
import { badgeOnGradient, brand, darkColors, lightColors, profileRowIcons } from "@/theme/tokens";
import { countLiveRows, seedHiddenRows } from "@/testing/repoTestUtils";

jest.mock("@expo-google-fonts/inter", () => ({ useFonts: () => [true, null] }));
jest.mock("@/db/DatabaseProvider", () => ({
  DatabaseProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@/components/AvatarPicker", () => ({ pickAvatar: jest.fn() }));
// The real client opens a native SQLite database at import time; the tests use a file-backed db.
jest.mock("@/db/client", () => {
  // Delegates to the db that freshFile() opens for the current test.
  const db = new Proxy({}, { get: (_t, key) => (global.__PROFILE_TEST_DB__ as never)[key] });
  return { db };
});

declare global {
  var __PROFILE_TEST_DB__: object;
}

const pick = pickAvatar as jest.Mock;
let file: string;

beforeEach(() => {
  pick.mockReset();
});

function freshFile() {
  file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "mm-profile-")), "test.db");
  global.__PROFILE_TEST_DB__ = openTestDb(file).db;
}

async function renderProfile() {
  const view = await renderRouter("./app", { initialUrl: "/profile" });
  await screen.findByTestId("profile-name");
  return view;
}

function dbRow() {
  const { db } = openTestDb(file);
  return createProfileRepository(db as unknown as AnyDb).getProfile();
}

async function rename(value: string) {
  await fireEvent.press(screen.getByTestId("profile-edit-name"));
  await fireEvent.changeText(screen.getByTestId("profile-name-input"), value);
  await fireEvent.press(screen.getByTestId("profile-name-save"));
}

describe("Hồ sơ screen", () => {
  afterEach(() => jest.restoreAllMocks());

  it("keeps the screen below the status bar", async () => {
    jest.spyOn(safeArea, "useSafeAreaInsets").mockReturnValue({ top: 30, bottom: 0, left: 0, right: 0 });
    freshFile();
    await renderProfile();
    expect(screen.getByTestId("screen-profile")).toHaveStyle({ paddingTop: 30 });
  });

  it("AC1: persists the name Hoàng and the avatar across remount", async () => {
    freshFile();
    pick.mockResolvedValue("file:///a.jpg");
    const first = await renderProfile();
    await rename("Hoàng");
    await waitFor(() => expect(screen.getByTestId("profile-name").props.children).toBe("Hoàng"));
    await fireEvent.press(screen.getByTestId("profile-avatar"));
    await waitFor(() =>
      expect(screen.getByTestId("profile-avatar-image").props.source).toEqual({ uri: "file:///a.jpg" }),
    );
    first.unmount();

    const row = await dbRow();
    expect(row.display_name).toBe("Hoàng");
    expect(row.avatar_uri).toBe("file:///a.jpg");

    await renderProfile();
    expect(screen.getByTestId("profile-name").props.children).toBe("Hoàng");
    await waitFor(() =>
      expect(screen.getByTestId("profile-avatar-image").props.source).toEqual({ uri: "file:///a.jpg" }),
    );
  });

  it("AC1b: cancelling the picker keeps the avatar", async () => {
    freshFile();
    pick.mockResolvedValue(null);
    await renderProfile();
    await fireEvent.press(screen.getByTestId("profile-avatar"));
    await act(async () => {});
    expect(screen.queryByTestId("profile-avatar-image")).toBeNull();
    expect((await dbRow()).avatar_uri).toBeNull();
  });

  it("AC2: an empty name is rejected and not saved", async () => {
    freshFile();
    await renderProfile();
    await rename("Hoàng");
    await waitFor(() => expect(screen.getByTestId("profile-name").props.children).toBe("Hoàng"));

    await rename("   ");
    expect(screen.getByTestId("profile-name-error").props.children).toBe(vi.profile.nameRequired);
    expect((await dbRow()).display_name).toBe("Hoàng");
  });

  it("AC3: the three rows navigate", async () => {
    freshFile();
    await renderProfile();
    for (const [row, pathname, screenId] of [
      ["row-bank-accounts", "/bank-accounts", "screen-bank-accounts"],
      ["row-categories", "/categories", "screen-categories"],
      ["row-settings", "/settings", "screen-settings"],
    ]) {
      await fireEvent.press(screen.getByTestId(row));
      expect(screen).toHavePathname(pathname);
      expect(screen.getByTestId(screenId)).toBeTruthy();
      await act(async () => {
        router.back();
      });
      await screen.findByTestId("screen-profile");
    }
  });

  it("AC3: no money-source mention; the category count is the expense categories only", async () => {
    freshFile();
    const db = openTestDb(file).db as unknown as AnyDb;
    await seedHiddenRows(db);
    const before = await countLiveRows(db);
    await renderProfile();
    expect(screen.queryByText(/Nguồn tiền/)).toBeNull();
    await waitFor(() => expect(within(screen.getByTestId("row-categories")).getByText("9")).toBeTruthy());
    expect(await countLiveRows(db)).toEqual(before);
  });

  it("AC4: works offline", async () => {
    freshFile();
    pick.mockResolvedValue("file:///b.jpg");
    const fetchMock = jest.fn(() => {
      throw new Error("network disabled");
    });
    const original = global.fetch;
    global.fetch = fetchMock as unknown as typeof fetch;
    try {
      await renderProfile();
      await rename("Lan");
      await fireEvent.press(screen.getByTestId("profile-avatar"));
      await fireEvent.press(screen.getByTestId("row-settings"));
      expect(screen).toHavePathname("/settings");
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      global.fetch = original;
    }
  });

  describe.each(["light", "dark"] as const)("#853 name field is not clipped in %s", (scheme) => {
    afterEach(() => act(async () => useThemeStore.getState().setPreference("light")));

    it("gives the input and the buttons a 44 dp touch area and room for accents", async () => {
      freshFile();
      await renderProfile();
      await act(async () => useThemeStore.getState().setPreference(scheme));
      const edit = StyleSheet.flatten(screen.getByTestId("profile-edit-name").props.style);
      expect(edit.minHeight).toBeGreaterThanOrEqual(44);
      expect(edit.height).toBeUndefined();

      await fireEvent.press(screen.getByTestId("profile-edit-name"));
      await fireEvent.changeText(screen.getByTestId("profile-name-input"), "Hoàng Tố Ấn");
      const input = StyleSheet.flatten(screen.getByTestId("profile-name-input").props.style);
      expect(input.minHeight).toBeGreaterThanOrEqual(44);
      expect(input.height).toBeUndefined();
      expect(input.paddingVertical).toBeGreaterThan(0);
      expect(input.includeFontPadding).toBe(false);
      expect(input.textAlignVertical).toBe("center");

      const save = StyleSheet.flatten(screen.getByTestId("profile-name-save").props.style);
      expect(save.minHeight).toBeGreaterThanOrEqual(44);
      expect(save.height).toBeUndefined();
    });
  });

  describe.each(["light", "dark"] as const)("#706 v1.1 colours in %s", (scheme) => {
    async function renderWithAccount() {
      freshFile();
      const { db } = openTestDb(file);
      await createBankAccountRepository(db as unknown as AnyDb).addAccount({
        bank_bin: "970436",
        account_no: "0123456789",
        account_name: "NGUYEN VAN A",
      });
      await renderProfile();
      await act(async () => useThemeStore.getState().setPreference(scheme));
    }

    afterEach(() => act(async () => useThemeStore.getState().setPreference("light")));

    it("paints the card and avatar with the brand gradient and a translucent badge", async () => {
      await renderWithAccount();
      const card = await screen.findByTestId("profile-default-account");
      expect(within(card).getByTestId("profile-account-gradient")).toBeTruthy();
      expect(card).not.toHaveStyle({ backgroundColor: brand.gradient.from });
      expect(screen.getByTestId("profile-avatar-gradient")).toBeTruthy();
      expect(screen.getByTestId("profile-avatar")).not.toHaveStyle({ backgroundColor: brand.gradient.from });
      expect(screen.getByTestId("profile-default-badge")).toHaveStyle({ backgroundColor: badgeOnGradient });
    });

    it("gives the four row icons their own board colours", async () => {
      await renderWithAccount();
      const primary = (scheme === "light" ? lightColors : darkColors).primary;
      const expected = {
        "row-bank-accounts": profileRowIcons[scheme].bank,
        "row-categories": profileRowIcons[scheme].categories,
        "row-settings": profileRowIcons[scheme].settings,
        "row-onboarding": primary,
      };
      const seen = new Set<string>();
      for (const [id, color] of Object.entries(expected)) {
        const row = screen.getByTestId(id);
        seen.add(color);
        expect(findColor(row)).toBe(color);
      }
      expect(seen.size).toBe(4);
    });
  });
});

// First child (the icon svg) of a row carries the colour in its props.
function findColor(node: { children?: unknown[]; props?: Record<string, unknown> }): unknown {
  const stack: unknown[] = [node];
  while (stack.length) {
    const n = stack.shift() as { children?: unknown[]; props?: Record<string, unknown> };
    if (!n || typeof n !== "object") continue;
    const p = n.props ?? {};
    for (const key of ["color", "stroke", "fill"]) {
      const v = p[key];
      if (typeof v === "string" && v.startsWith("#")) return v;
    }
    stack.push(...(n.children ?? []));
  }
  return undefined;
}

describe("Hồ sơ keyboard key (#849)", () => {
  afterEach(() => jest.restoreAllMocks());

  it("AC1: Hoàn tất on the name field saves it", async () => {
    freshFile();
    await renderProfile();
    await fireEvent.press(screen.getByTestId("profile-edit-name"));
    const input = screen.getByTestId("profile-name-input");
    expect(input.props.returnKeyType).toBe("done");
    await fireEvent.changeText(input, "Hoàng");
    await fireEvent(input, "submitEditing");
    await waitFor(() => expect(screen.getByTestId("profile-name").props.children).toBe("Hoàng"));
    expect((await dbRow()).display_name).toBe("Hoàng");
  });

  it("AC2: an empty name shows the error and keeps editing", async () => {
    freshFile();
    await renderProfile();
    await fireEvent.press(screen.getByTestId("profile-edit-name"));
    const input = screen.getByTestId("profile-name-input");
    await fireEvent.changeText(input, "  ");
    await fireEvent(input, "submitEditing");
    expect(await screen.findByTestId("profile-name-error")).toBeTruthy();
    expect(screen.getByTestId("profile-name-input")).toBeTruthy();
  });

  it("AC3: key and Lưu together save once", async () => {
    freshFile();
    await renderProfile();
    await fireEvent.press(screen.getByTestId("profile-edit-name"));
    const input = screen.getByTestId("profile-name-input");
    await fireEvent.changeText(input, "Hoàng");
    fireEvent(input, "submitEditing");
    fireEvent.press(screen.getByTestId("profile-name-save"));
    await waitFor(() => expect(screen.getByTestId("profile-name").props.children).toBe("Hoàng"));
  });
});
