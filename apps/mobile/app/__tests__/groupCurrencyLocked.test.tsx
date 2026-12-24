import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { eq } from "drizzle-orm";
import { act } from "react";
import { router } from "expo-router";
import { fireEvent, renderRouter, screen, waitFor } from "expo-router/testing-library";

import { createGroupRepository, createProfileRepository, createTransactionRepository } from "@/db/repositories";
import { transactions } from "@/db/schema";
import type { AnyDb } from "@/db/seed";
import { openTestDb } from "@/db/testing/testDb";
import { DEFAULT_CATEGORIES } from "@/lib/category/defaults";

jest.mock("@expo-google-fonts/inter", () => ({ useFonts: () => [true, null] }));
jest.mock("@/db/DatabaseProvider", () => ({
  DatabaseProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@/db/client", () => {
  const db = new Proxy({}, { get: (_t, key) => (global.__GCURL_TEST_DB__ as never)[key] });
  return { db };
});

declare global {
  var __GCURL_TEST_DB__: object;
}

let file: string;
function freshFile() {
  file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "mm-gcur-")), "test.db");
  global.__GCURL_TEST_DB__ = openTestDb(file).db;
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

async function addExpense(groupId: string) {
  const sqlite = openTestDb(file);
  const row = await createTransactionRepository(sqlite.db).create({
    type: "expense",
    amount: 50000,
    category_id: DEFAULT_CATEGORIES[0].id,
    occurred_at: "2026-12-02T05:00:00Z",
  });
  sqlite.db.update(transactions).set({ group_id: groupId }).where(eq(transactions.id, row.id)).run();
}

describe("Group currency field", () => {
  beforeEach(async () => {
    freshFile();
    await createProfileRepository(d()).setDisplayName("Hoàng");
  });
  it("AC3: a group with an expense shows the locked message and keeps its currency", async () => {
    const g = await groupsRepo().createGroup({ name: "Đà Lạt" });
    await addExpense(g.id);
    await renderEdit(g.id);
    expect(screen.getByTestId("group-currency-locked")).toHaveTextContent(
      "Nhóm đã có khoản chi nên không đổi được tiền tệ.",
    );
    expect(screen.queryByTestId("group-currency-change")).toBeNull();
    await fireEvent.changeText(screen.getByTestId("group-name"), "Đà Lạt 2");
    await fireEvent.press(screen.getByTestId("group-save"));
    await waitFor(async () => expect((await groupsRepo().getGroup(g.id)).name).toBe("Đà Lạt 2"));
    expect((await groupsRepo().getGroup(g.id)).currency).toBe("VND");
  });
});
