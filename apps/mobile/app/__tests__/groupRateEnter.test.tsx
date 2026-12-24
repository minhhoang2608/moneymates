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
  const db = new Proxy({}, { get: (_t, key) => (global.__GGROUPRATEENTER_DB__ as never)[key] });
  return { db };
});

declare global {
  var __GGROUPRATEENTER_DB__: object;
}

let file: string;
function freshFile() {
  file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "mm-grate-enter-")), "test.db");
  global.__GGROUPRATEENTER_DB__ = openTestDb(file).db;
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
afterEach(() => useThemeStore.setState({ preference: "auto", hydrated: false }));

beforeEach(async () => {
  freshFile();
  await createProfileRepository(d()).setDisplayName("Hoàng");
});

describe("Group rate field (Enter)", () => {
  it("Enter in the rate field closes the keyboard without saving (#932)", async () => {
    const g = await groupsRepo().createGroup({ name: "Tokyo", currency: "USD" });
    await spend(g.id, [g.members[0].id]);
    await renderEdit(g.id);
    expect(screen.getByTestId("group-currency-locked")).toBeTruthy();
    const input = screen.getByTestId("group-rate-input");
    expect(input.props.returnKeyType).toBe("done");
    expect(input.props.submitBehavior).toBe("blurAndSubmit");
    await fireEvent.changeText(screen.getByTestId("group-rate-input"), "26.000");
    fireEvent(screen.getByTestId("group-rate-input"), "submitEditing");
    expect(screen.getByTestId("screen-group-edit")).toBeTruthy();
    expect(screen.getByTestId("group-save")).toBeTruthy();
    await save();
    await waitFor(async () => expect((await row(g.id)).exchange_rate).toBe(260_000_000));
  });
});
