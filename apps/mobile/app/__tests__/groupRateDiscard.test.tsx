import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { act } from "react";
import { router } from "expo-router";
import { fireEvent, renderRouter, screen } from "expo-router/testing-library";

import { createGroupRepository, createProfileRepository } from "@/db/repositories";
import type { AnyDb } from "@/db/seed";
import { useThemeStore } from "@/stores/theme";
import { vi } from "@/i18n/vi";
import { openTestDb } from "@/db/testing/testDb";

jest.mock("@expo-google-fonts/inter", () => ({ useFonts: () => [true, null] }));
jest.mock("@/db/DatabaseProvider", () => ({
  DatabaseProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@/db/client", () => {
  const db = new Proxy({}, { get: (_t, key) => (global.__GGROUPRATEDISCARD_DB__ as never)[key] });
  return { db };
});

declare global {
  var __GGROUPRATEDISCARD_DB__: object;
}

let file: string;
function freshFile() {
  file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "mm-grate-")), "test.db");
  global.__GGROUPRATEDISCARD_DB__ = openTestDb(file).db;
}
const d = () => openTestDb(file).db as unknown as AnyDb;
const groupsRepo = () => createGroupRepository(d());

// Start on the list so the form has a screen to go back to, as in the app.
async function renderEdit(id: string) {
  await renderRouter("./app", { initialUrl: "/groups" });
  await screen.findByTestId("screen-groups");
  await act(async () => {
    router.push(`/group/edit?id=${id}`);
  });
  await screen.findByTestId("screen-group-edit");
  await screen.findByTestId("group-currency");
}

const save = async () => fireEvent.press(screen.getByTestId("group-save"));
afterEach(() => useThemeStore.setState({ preference: "auto", hydrated: false }));

beforeEach(async () => {
  freshFile();
  await createProfileRepository(d()).setDisplayName("Hoàng");
});

describe("Group rate field (discard)", () => {
  it("editing only the rate asks before discarding", async () => {
    const g = await groupsRepo().createGroup({ name: "Seoul", currency: "USD" });
    await renderEdit(g.id);
    await fireEvent.changeText(screen.getByTestId("group-rate-input"), "25.000");
    await fireEvent.press(screen.getByTestId("group-close"));
    expect(await screen.findByText(vi.discardChanges.title)).toBeTruthy();
  });
});
