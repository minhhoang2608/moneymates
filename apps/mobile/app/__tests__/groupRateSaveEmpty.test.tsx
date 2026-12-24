import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { fireEvent, renderRouter, screen, waitFor } from "expo-router/testing-library";

import { createGroupRepository, createProfileRepository, createGroupExpenseRepository } from "@/db/repositories";
import type { AnyDb } from "@/db/seed";
import { useThemeStore } from "@/stores/theme";
import { openTestDb } from "@/db/testing/testDb";

jest.mock("@expo-google-fonts/inter", () => ({ useFonts: () => [true, null] }));
jest.mock("@/db/DatabaseProvider", () => ({
  DatabaseProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@/db/client", () => {
  const db = new Proxy({}, { get: (_t, key) => (global.__GGROUPRATESAVEEMPTY_DB__ as never)[key] });
  return { db };
});

declare global {
  var __GGROUPRATESAVEEMPTY_DB__: object;
}

let file: string;
function freshFile() {
  file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "mm-grate-")), "test.db");
  global.__GGROUPRATESAVEEMPTY_DB__ = openTestDb(file).db;
}
const d = () => openTestDb(file).db as unknown as AnyDb;
const groupsRepo = () => createGroupRepository(d());

// Start on the list so the form has a screen to go back to, as in the app.
async function renderEdit(id?: string) {
  await renderRouter("./app", { initialUrl: id ? `/group/edit?id=${id}` : "/group/edit" });
  await screen.findByTestId("screen-group-edit");
  await screen.findByTestId("group-currency");
}

async function spend(groupId: string, memberIds: string[]) {
  await createGroupExpenseRepository(d()).createGroupExpense({
    groupId,
    amount: 20000,
    payerMemberId: memberIds[0],
    splitMode: "equal",
    shares: memberIds.map((m) => ({ memberId: m })),
    occurredAt: "2026-12-02T05:00:00Z",
  });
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

describe("Group rate field (save empty)", () => {
  it("a foreign group without a rate saves null and still takes expenses", async () => {
    await renderEdit();
    await pickCurrency("USD");
    await fireEvent.changeText(screen.getByTestId("group-name"), "Seoul");
    await save();
    await waitFor(async () => expect((await groupsRepo().listGroups()).length).toBe(1));
    const g = (await groupsRepo().listGroups())[0];
    const full = await row(g.id);
    expect(full.exchange_rate).toBeNull();
    await expect(spend(g.id, [full.members[0].id])).resolves.toBeUndefined();
  });
});
