import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { act } from "react";
import { router } from "expo-router";
import { fireEvent, renderRouter, screen, waitFor } from "expo-router/testing-library";

import {
  createCustomCurrencyRepository,
  createGroupRepository,
  createPreferencesRepository,
  createProfileRepository,
} from "@/db/repositories";
import type { AnyDb } from "@/db/seed";
import { openTestDb } from "@/db/testing/testDb";

jest.mock("@expo-google-fonts/inter", () => ({ useFonts: () => [true, null] }));
jest.mock("@/db/DatabaseProvider", () => ({
  DatabaseProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("expo-constants", () => ({
  __esModule: true,
  default: { expoConfig: { version: "1.1.0", extra: { buildSha: "30d8407" } } },
}));
jest.mock("@/db/client", () => {
  const db = new Proxy({}, { get: (_t, key) => (global.__GCURADD_TEST_DB__ as never)[key] });
  return { db };
});

declare global {
  var __GCURADD_TEST_DB__: object;
}

let file: string;
const d = () => openTestDb(file).db as unknown as AnyDb;

async function renderPath(url: string, ready: string) {
  await renderRouter("./app", { initialUrl: "/groups" });
  await screen.findByTestId("screen-groups", {}, { timeout: 8000 });
  await act(async () => {
    router.push(url);
  });
  await screen.findByTestId(ready, {}, { timeout: 8000 });
}

async function addLak() {
  await fireEvent.press(await screen.findByTestId("currency-add"));
  await fireEvent.changeText(await screen.findByTestId("currency-add-code"), "lak");
  await fireEvent.changeText(screen.getByTestId("currency-add-name"), "Kíp Lào");
  await fireEvent.press(screen.getByTestId("currency-add-submit"));
}

jest.setTimeout(30000);

describe("Add own currency from the picker", () => {
  beforeEach(async () => {
    file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "mm-gcuradd-")), "test.db");
    global.__GCURADD_TEST_DB__ = openTestDb(file).db;
    await createProfileRepository(d()).setDisplayName("Hoàng");
  });

  it("AC2: adding an existing code shows the error and creates nothing", async () => {
    await renderPath("/group/edit", "group-currency");
    await fireEvent.press(screen.getByTestId("group-currency-change"));
    await fireEvent.press(await screen.findByTestId("currency-add"));
    await fireEvent.changeText(await screen.findByTestId("currency-add-code"), "USD");
    await fireEvent.changeText(screen.getByTestId("currency-add-name"), "Đô");
    await fireEvent.press(screen.getByTestId("currency-add-submit"));
    expect(await screen.findByText("Loại tiền này đã có.")).toBeTruthy();
    expect(await createCustomCurrencyRepository(d()).list()).toEqual([]);
  });

  it("AC1: LAK added in a new group is selected, saved with the group, and listed in Cài đặt", async () => {
    await renderPath("/group/edit", "group-currency");
    await fireEvent.press(screen.getByTestId("group-currency-change"));
    await addLak();
    await waitFor(() => expect(screen.getByTestId("group-currency")).toHaveTextContent("LAK · Kíp Lào"));
    await fireEvent.changeText(screen.getByTestId("group-name"), "Lào");
    await fireEvent.press(screen.getByTestId("group-save"));
    await waitFor(async () => {
      const list = await createGroupRepository(d()).listGroups();
      expect(list.find((g) => g.name === "Lào")?.currency).toBe("LAK");
    });
    expect(await createCustomCurrencyRepository(d()).list()).toEqual([
      { code: "LAK", nameVi: "Kíp Lào", minorDigits: 0 },
    ]);
  });
});
