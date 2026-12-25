import fs from "node:fs";
import os from "node:os";
import path from "node:path";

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
  const db = new Proxy({}, { get: (_t, key) => (global.__GGROUPRATEREOPEN_DB__ as never)[key] });
  return { db };
});

declare global {
  var __GGROUPRATEREOPEN_DB__: object;
}

let file: string;
function freshFile() {
  file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "mm-grate-reopen-")), "test.db");
  global.__GGROUPRATEREOPEN_DB__ = openTestDb(file).db;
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

describe("Group rate field (reopen)", () => {
  it("shows the saved rate again when Sửa nhóm is reopened (#949)", async () => {
    const g = await groupsRepo().createGroup({ name: "Tokyo", currency: "USD" });
    await renderEdit(g.id);
    await fireEvent.changeText(screen.getByTestId("group-rate-input"), "26.000");
    await fireEvent.press(screen.getByTestId("group-save"));
    await waitFor(async () => expect((await groupsRepo().getGroup(g.id)).exchange_rate).toBe(260_000_000));
    await renderEdit(g.id);
    await waitFor(() => expect(screen.getByTestId("group-rate-input").props.value).toBe("26.000"));
  });

  it("typing digits only (26000) reopens as 26.000 (#994)", async () => {
    const g = await groupsRepo().createGroup({ name: "Tokyo", currency: "USD" });
    await renderEdit(g.id);
    await fireEvent.changeText(screen.getByTestId("group-rate-input"), "26000");
    await fireEvent.press(screen.getByTestId("group-save"));
    await waitFor(async () => expect((await groupsRepo().getGroup(g.id)).exchange_rate).toBe(260_000_000));
    await renderEdit(g.id);
    await waitFor(() => expect(screen.getByTestId("group-rate-input").props.value).toBe("26.000"));
  });

  it("a comma is a decimal separator: 26,000 is rate 26, not 26.000 (cause of #994)", () => {
    expect(parseExchangeRate("26,000")).toEqual(parseExchangeRate("26"));
    expect(formatExchangeRate(260_000)).toBe("26");
    expect(formatExchangeRate(260_000_000)).toBe("26.000");
  });
});
