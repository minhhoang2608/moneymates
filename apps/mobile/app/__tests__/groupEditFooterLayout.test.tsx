import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { StyleSheet } from "react-native";
import { fireEvent, renderRouter, screen, waitFor } from "expo-router/testing-library";

import { createGroupRepository, createProfileRepository } from "@/db/repositories";
import type { AnyDb } from "@/db/seed";
import { formatExchangeRate, parseExchangeRate } from "@/lib/money/exchangeRate";
import { useThemeStore } from "@/stores/theme";
import { openTestDb } from "@/db/testing/testDb";

jest.mock("@expo-google-fonts/inter", () => ({ useFonts: () => [true, null] }));
jest.mock("@/db/DatabaseProvider", () => ({
  DatabaseProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@/db/client", () => {
  const db = new Proxy({}, { get: (_t, key) => (global.__GGROUPFOOTER_DB__ as never)[key] });
  return { db };
});

declare global {
  var __GGROUPFOOTER_DB__: object;
}

let file: string;
function freshFile() {
  file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "mm-gfooter-")), "test.db");
  global.__GGROUPFOOTER_DB__ = openTestDb(file).db;
}
const d = () => openTestDb(file).db as unknown as AnyDb;
const groupsRepo = () => createGroupRepository(d());

async function renderEdit(id: string) {
  await renderRouter("./app", { initialUrl: `/group/edit?id=${id}` });
  await screen.findByTestId("screen-group-edit");
  await screen.findByTestId("group-rate-input");
}

afterEach(() => useThemeStore.setState({ preference: "auto", hydrated: false }));

beforeEach(async () => {
  freshFile();
  await createProfileRepository(d()).setDisplayName("Hoàng");
});

describe("Sửa nhóm footer layout (#1010)", () => {
  it("keeps the save footer in the layout flow, outside the scroll view", async () => {
    const g = await groupsRepo().createGroup({ name: "Tokyo", currency: "USD" });
    await renderEdit(g.id);
    const save = screen.getByTestId("group-save");
    let node = save.parent;
    while (node && node.props.testID !== "screen-group-edit" && node.parent?.props.testID !== "screen-group-edit") {
      node = node.parent;
    }
    expect(node).toBeTruthy();
    expect(StyleSheet.flatten(node!.props.style)?.position).not.toBe("absolute");
  });

  it("typing a rate does not close the form; saving stores it and closes once", async () => {
    const g = await groupsRepo().createGroup({ name: "Tokyo", currency: "USD" });
    await renderEdit(g.id);
    const input = screen.getByTestId("group-rate-input");
    await fireEvent(input, "focus");
    await fireEvent.changeText(input, "26000");
    expect(screen.getByTestId("screen-group-edit")).toBeTruthy();
    expect(screen.getByTestId("group-rate-input").props.value).toBe("26000");
    await fireEvent.press(screen.getByTestId("group-save"));
    await waitFor(async () => expect((await groupsRepo().getGroup(g.id)).exchange_rate).toBe(260_000_000));
  });
});
