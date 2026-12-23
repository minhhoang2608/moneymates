import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { fireEvent, renderRouter, screen, waitFor } from "expo-router/testing-library";

import { queryClient } from "@/api/QueryProvider";
import { createGroupExpenseRepository, createGroupRepository } from "@/db/repositories";
import type { AnyDb } from "@/db/seed";
import { openTestDb } from "@/db/testing/testDb";
import { catId } from "@/testing/repoTestUtils";

jest.mock("@expo-google-fonts/inter", () => ({ useFonts: () => [true, null] }));
jest.mock("@/db/DatabaseProvider", () => ({
  DatabaseProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@/db/client", () => {
  const db = new Proxy({}, { get: (_t, key) => (global.__DAY_POPUP_TEST_DB__ as never)[key] });
  return { db };
});

declare global {
  var __DAY_POPUP_TEST_DB__: object;
}

beforeEach(() => {
  jest.useFakeTimers({
    now: new Date("2026-12-12T05:00:00Z"),
    doNotFake: [
      "setTimeout",
      "clearTimeout",
      "setInterval",
      "clearInterval",
      "setImmediate",
      "clearImmediate",
      "nextTick",
      "queueMicrotask",
      "requestAnimationFrame",
      "cancelAnimationFrame",
      "performance",
      "hrtime",
    ],
  });
  queryClient.clear();
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "mm-daypopup-")), "test.db");
  global.__DAY_POPUP_TEST_DB__ = openTestDb(file).db;
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

const db = () => global.__DAY_POPUP_TEST_DB__ as unknown as AnyDb;

async function seed() {
  const g = await createGroupRepository(db()).createGroup({ name: "Đà Lạt", members: ["An", "Bình", "Chi"] });
  const ids = g.members.map((m) => m.id);
  for (const [amount, at] of [
    [400000, "2026-12-05T03:00:00Z"],
    [600000, "2026-12-05T05:00:00Z"],
    [200000, "2026-12-06T03:00:00Z"],
  ] as const) {
    await createGroupExpenseRepository(db()).createGroupExpense({
      groupId: g.id,
      amount,
      payerMemberId: ids[1],
      splitMode: "equal",
      shares: ids.map((memberId) => ({ memberId })),
      occurredAt: at,
      categoryId: catId("Ăn uống", "expense"),
    });
  }
}

describe("Home day popup (#547)", () => {
  it("opens on a day, lists its expenses, moves to the next day and shows the empty state", async () => {
    await seed();
    await renderRouter("./app", { initialUrl: "/" });
    await screen.findByTestId("screen-overview");
    await fireEvent.press(screen.getByTestId("home-day-5"));
    expect(await screen.findByTestId("day-sheet-summary")).toHaveTextContent("Phần bạn 250.000đ · 2 khoản");
    await waitFor(() => expect(screen.getAllByTestId(/^day-sheet-sub-/)[0]).toHaveTextContent("Đà Lạt · An trả"));
    expect(screen.getAllByTestId(/^day-sheet-tile-/)[0]).toHaveTextContent("ĂU");
    await fireEvent.press(screen.getByTestId("day-sheet-next"));
    await waitFor(() => expect(screen.getByTestId("day-sheet-title")).toHaveTextContent("Chủ Nhật, 06/12"));
    await waitFor(() =>
      expect(screen.getByTestId("day-sheet-summary")).toHaveTextContent("Phần bạn 50.000đ · 1 khoản"),
    );
    await fireEvent.press(screen.getByTestId("day-sheet-next"));
    expect(await screen.findByTestId("day-sheet-empty")).toHaveTextContent("Chưa có khoản chi trong ngày này.");
  });

  it("opens History filtered to the day", async () => {
    await seed();
    await renderRouter("./app", { initialUrl: "/" });
    await screen.findByTestId("screen-overview");
    await fireEvent.press(screen.getByTestId("home-day-5"));
    await fireEvent.press(await screen.findByTestId("day-sheet-history"));
    expect(await screen.findByTestId("screen-history")).toBeTruthy();
    expect(await screen.findByTestId("history-day-2026-12-05")).toBeTruthy();
    expect(screen.queryByTestId("history-day-2026-12-06")).toBeNull();
  });

  it("empty day: add opens the new expense form", async () => {
    await seed();
    await renderRouter("./app", { initialUrl: "/" });
    await screen.findByTestId("screen-overview");
    await fireEvent.press(screen.getByTestId("home-day-9"));
    await fireEvent.press(await screen.findByTestId("day-sheet-add"));
    await waitFor(() => expect(screen.queryByTestId("day-sheet")).toBeNull());
  });
});
