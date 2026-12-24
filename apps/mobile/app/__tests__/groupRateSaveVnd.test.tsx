import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { fireEvent, renderRouter, screen, waitFor } from "expo-router/testing-library";

import { createGroupRepository, createProfileRepository } from "@/db/repositories";
import type { AnyDb } from "@/db/seed";
import { useThemeStore } from "@/stores/theme";
import { openTestDb } from "@/db/testing/testDb";

jest.mock("@expo-google-fonts/inter", () => ({ useFonts: () => [true, null] }));
jest.mock("@/db/DatabaseProvider", () => ({
  DatabaseProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@/db/client", () => {
  const db = new Proxy({}, { get: (_t, key) => (global.__GGROUPRATESAVEVND_DB__ as never)[key] });
  return { db };
});

declare global {
  var __GGROUPRATESAVEVND_DB__: object;
}

let file: string;
function freshFile() {
  file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "mm-grate-")), "test.db");
  global.__GGROUPRATESAVEVND_DB__ = openTestDb(file).db;
}
const d = () => openTestDb(file).db as unknown as AnyDb;
const groupsRepo = () => createGroupRepository(d());

// Start on the list so the form has a screen to go back to, as in the app.
async function renderEdit(id?: string) {
  await renderRouter("./app", { initialUrl: id ? `/group/edit?id=${id}` : "/group/edit" });
  await screen.findByTestId("screen-group-edit");
  await screen.findByTestId("group-currency");
}

const row = async (id: string) => groupsRepo().getGroup(id);
const save = async () => fireEvent.press(screen.getByTestId("group-save"));
async function pickCurrency(code: string) {
  await fireEvent.press(screen.getByTestId("group-currency-change"));
  await fireEvent.changeText(await screen.findByTestId("currency-search"), code);
  await fireEvent.press(await screen.findByTestId(`currency-option-${code}`));
}

afterEach(() => useThemeStore.setState({ preference: "auto", hydrated: false }));

beforeEach(async () => {
  freshFile();
  await createProfileRepository(d()).setDisplayName("Hoàng");
});

describe("Group rate field (back to VND)", () => {
  it("switching back to VND clears the typed rate", async () => {
    await renderEdit();
    await pickCurrency("USD");
    await fireEvent.changeText(screen.getByTestId("group-rate-input"), "26.000");
    await pickCurrency("VND");
    await fireEvent.changeText(screen.getByTestId("group-name"), "Hà Nội");
    await save();
    await waitFor(async () => expect((await groupsRepo().listGroups()).length).toBe(1));
    expect((await row((await groupsRepo().listGroups())[0].id)).exchange_rate).toBeNull();
  });
});
