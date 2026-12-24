import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { act } from "react";
import { router } from "expo-router";
import { fireEvent, renderRouter, screen, waitFor } from "expo-router/testing-library";

import { createGroupRepository, createProfileRepository } from "@/db/repositories";
import type { AnyDb } from "@/db/seed";
import { openTestDb } from "@/db/testing/testDb";

jest.mock("@expo-google-fonts/inter", () => ({ useFonts: () => [true, null] }));
jest.mock("@/db/DatabaseProvider", () => ({
  DatabaseProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@/db/client", () => {
  const db = new Proxy({}, { get: (_t, key) => (global.__GCURS_TEST_DB__ as never)[key] });
  return { db };
});

declare global {
  var __GCURS_TEST_DB__: object;
}

let file: string;
function freshFile() {
  file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "mm-gcur-")), "test.db");
  global.__GCURS_TEST_DB__ = openTestDb(file).db;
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

  it("AC1: prefills VND, picks USD by search and saves it", async () => {
    await renderEdit();
    expect(screen.getByTestId("group-currency")).toHaveTextContent("VND · Đồng Việt Nam");
    await pick("USD");
    expect(screen.getByTestId("group-currency")).toHaveTextContent("USD · Đô la Mỹ");
    await fireEvent.changeText(screen.getByTestId("group-name"), "Seoul");
    await fireEvent.press(screen.getByTestId("group-save"));
    await waitFor(async () => expect(await groupsRepo().listGroups()).toHaveLength(1));
    expect((await groupsRepo().listGroups())[0].currency).toBe("USD");
  });
});
