import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { fireEvent, renderRouter, screen, waitFor } from "expo-router/testing-library";

import { createGroupRepository, createProfileRepository } from "@/db/repositories";
import type { AnyDb } from "@/db/seed";
import { useExpenseChanges } from "@/stores/expenseChanges";
import { useThemeStore } from "@/stores/theme";
import { openTestDb } from "@/db/testing/testDb";

jest.mock("@expo-google-fonts/inter", () => ({ useFonts: () => [true, null] }));
jest.mock("@/db/DatabaseProvider", () => ({
  DatabaseProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@/db/client", () => {
  const db = new Proxy({}, { get: (_t, key) => (global.__GGROUPRATEBUMP_DB__ as never)[key] });
  return { db };
});

declare global {
  var __GGROUPRATEBUMP_DB__: object;
}

let file: string;
function freshFile() {
  file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "mm-grate-")), "test.db");
  global.__GGROUPRATEBUMP_DB__ = openTestDb(file).db;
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
afterEach(() => useThemeStore.setState({ preference: "auto", hydrated: false }));

beforeEach(async () => {
  freshFile();
  await createProfileRepository(d()).setDisplayName("Hoàng");
});

describe("Group rate save refresh", () => {
  it("saving a changed rate bumps the expense changes", async () => {
    const g = await groupsRepo().createGroup({ name: "Seoul", currency: "USD", members: ["An"] });
    await renderEdit(g.id);
    await waitFor(() => expect(screen.getByTestId("group-name").props.value).toBe("Seoul"));
    const v0 = useExpenseChanges.getState().version;
    await fireEvent.changeText(screen.getByTestId("group-rate-input"), "26.000");
    await save();
    await waitFor(() => expect(useExpenseChanges.getState().version).toBe(v0 + 1));
    expect((await row(g.id)).exchange_rate).toBe(260_000_000);
  });
});
