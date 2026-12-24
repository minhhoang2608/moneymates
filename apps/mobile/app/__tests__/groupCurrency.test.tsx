import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { act } from "react";
import { router } from "expo-router";
import { fireEvent, renderRouter, screen, waitFor } from "expo-router/testing-library";

import { createGroupRepository, createPreferencesRepository, createProfileRepository } from "@/db/repositories";
import type { AnyDb } from "@/db/seed";
import { openTestDb } from "@/db/testing/testDb";

jest.mock("@expo-google-fonts/inter", () => ({ useFonts: () => [true, null] }));
jest.mock("@/db/DatabaseProvider", () => ({
  DatabaseProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@/db/client", () => {
  const db = new Proxy({}, { get: (_t, key) => (global.__GCUR_TEST_DB__ as never)[key] });
  return { db };
});

declare global {
  var __GCUR_TEST_DB__: object;
}

let file: string;
function freshFile() {
  file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "mm-gcur-")), "test.db");
  global.__GCUR_TEST_DB__ = openTestDb(file).db;
}
const d = () => openTestDb(file).db as unknown as AnyDb;
const groupsRepo = () => createGroupRepository(d());

// Start on the list so the form has a screen to go back to, as in the app.
async function renderEdit(id?: string) {
  await renderRouter("./app", { initialUrl: "/groups" });
  await screen.findByTestId("screen-groups");
  await act(async () => {
    router.push(id ? `/group/edit?id=${id}` : "/group/edit");
  });
  await screen.findByTestId("screen-group-edit");
  await screen.findByTestId("group-currency");
}

async function pick(code: string, query = code) {
  await fireEvent.press(screen.getByTestId("group-currency-change"));
  await fireEvent.changeText(await screen.findByTestId("currency-search"), query);
  await fireEvent.press(await screen.findByTestId(`currency-option-${code}`));
}

describe("Group currency field", () => {
  beforeEach(async () => {
    freshFile();
    await createProfileRepository(d()).setDisplayName("Hoàng");
  });

  it("AC2: prefills the default currency from Cài đặt; existing groups keep theirs", async () => {
    await createPreferencesRepository(d()).setDefaultCurrency("EUR");
    await renderEdit();
    expect(screen.getByTestId("group-currency")).toHaveTextContent("EUR · Euro");
  });
  it("AC2: an existing VND group stays VND when the default changes", async () => {
    const g = await groupsRepo().createGroup({ name: "Cũ" });
    await createPreferencesRepository(d()).setDefaultCurrency("EUR");
    await renderEdit(g.id);
    expect(screen.getByTestId("group-currency")).toHaveTextContent("VND · Đồng Việt Nam");
  });
  it("changing the currency marks the form dirty", async () => {
    await renderEdit();
    await pick("EUR");
    await fireEvent.press(screen.getByTestId("group-close"));
    expect(await screen.findByTestId("discard-popup", {}, { timeout: 3000 }).catch(() => null)).not.toBeNull();
  });
  it("AC3: an empty group can change currency", async () => {
    const g = await groupsRepo().createGroup({ name: "Trống" });
    await renderEdit(g.id);
    expect(screen.queryByTestId("group-currency-locked")).toBeNull();
    await pick("EUR");
    await fireEvent.press(screen.getByTestId("group-save"));
    await waitFor(async () => expect((await groupsRepo().getGroup(g.id)).currency).toBe("EUR"));
  });
});
