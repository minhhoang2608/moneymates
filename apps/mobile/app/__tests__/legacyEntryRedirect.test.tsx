import { renderRouter, screen } from "expo-router/testing-library";

import { openTestDb } from "@/db/testing/testDb";

jest.mock("@expo-google-fonts/inter", () => ({ useFonts: () => [true, null] }));
jest.mock("@/db/DatabaseProvider", () => ({
  DatabaseProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@/db/client", () => {
  const db = new Proxy({}, { get: (_t, key) => (global.__LEGACY_TEST_DB__ as never)[key] });
  return { db };
});

declare global {
  var __LEGACY_TEST_DB__: object;
}

beforeEach(() => {
  global.__LEGACY_TEST_DB__ = openTestDb().db;
});

describe("old /voice and /bill deep links open the sheet (#719)", () => {
  it.each([
    ["/voice", "voice-pane"],
    ["/bill", "bill-unavailable"],
  ])("%s", async (url, id) => {
    await renderRouter("./app", { initialUrl: url });
    await screen.findByTestId("add-expense-sheet");
    await screen.findByTestId(id);
    expect(screen).toHavePathname("/transaction/new");
    expect(screen.queryByTestId("screen-voice")).toBeNull();
    expect(screen.queryByTestId("screen-bill")).toBeNull();
  });

  it("keeps the group", async () => {
    await renderRouter("./app", { initialUrl: "/voice?groupId=g1" });
    await screen.findByTestId("add-expense-sheet");
    expect(screen).toHaveSearchParams({ mode: "voice", groupId: "g1" });
  });
});
