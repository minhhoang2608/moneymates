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
  const db = new Proxy({}, { get: (_t, key) => (global.__GCUREDIT_TEST_DB__ as never)[key] });
  return { db };
});

declare global {
  var __GCUREDIT_TEST_DB__: object;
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

jest.setTimeout(30000);

describe("Edit own currency from the picker", () => {
  beforeEach(async () => {
    file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "mm-gcuredit-")), "test.db");
    global.__GCUREDIT_TEST_DB__ = openTestDb(file).db;
    await createProfileRepository(d()).setDisplayName("Hoàng");
  });

  it("AC3: a currency used by a group is locked when opened from the group form", async () => {
    await createCustomCurrencyRepository(d()).addCurrency({ code: "LAK", name: "Kíp Lào", decimals: 0 });
    await createGroupRepository(d()).createGroup({ name: "Viêng Chăn", currency: "LAK" });
    await renderPath("/group/edit", "group-currency");
    await fireEvent.press(screen.getByTestId("group-currency-change"));
    await fireEvent.press(await screen.findByTestId("currency-edit-LAK"));
    expect(await screen.findByText("Đang dùng ở nhóm Viêng Chăn nên chỉ sửa được tên, không xoá được.")).toBeTruthy();
    expect(screen.queryByTestId("currency-edit-delete")).toBeNull();
    expect(screen.getByTestId("currency-edit-code").props.editable).toBe(false);
  });
});
