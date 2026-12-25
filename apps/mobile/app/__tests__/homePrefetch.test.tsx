import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { act, fireEvent, renderRouter, screen, waitFor } from "expo-router/testing-library";

import { queryClient } from "@/api/QueryProvider";
import { createGroupExpenseRepository, createGroupRepository } from "@/db/repositories";
import type { AnyDb } from "@/db/seed";
import { openTestDb } from "@/db/testing/testDb";
import { PREFETCH_AFTER_PAINT_MS } from "@/lib/home/prefetchDelay";
import { useDataVersion } from "@/stores/dataVersion";
import { catId } from "@/testing/repoTestUtils";
import { countCalls, repoCalls } from "@/testing/repoCalls";

jest.mock("@/db/repositories", () =>
  require("@/testing/repoCalls").spiedRepositories(jest.requireActual("@/db/repositories")),
);
jest.mock("@expo-google-fonts/inter", () => ({ useFonts: () => [true, null] }));
jest.mock("@/db/DatabaseProvider", () => ({
  DatabaseProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@/db/client", () => {
  const db = new Proxy({}, { get: (_t, key) => (global.__HOME_PREFETCH_TEST_DB__ as never)[key] });
  return { db };
});

declare global {
  var __HOME_PREFETCH_TEST_DB__: object;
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
  useDataVersion.setState({ version: 0 });
  repoCalls.length = 0;
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "mm-homeprefetch-")), "test.db");
  global.__HOME_PREFETCH_TEST_DB__ = openTestDb(file).db;
});
afterEach(() => {
  jest.useRealTimers();
});

async function settle() {
  for (let i = 0; i < 15; i++) await act(async () => {});
}

async function openHome() {
  const db = global.__HOME_PREFETCH_TEST_DB__ as unknown as AnyDb;
  const g = await createGroupRepository(db).createGroup({ name: "Đà Lạt", members: ["An", "Bình"] });
  const ids = g.members.map((m) => m.id);
  await createGroupExpenseRepository(db).createGroupExpense({
    groupId: g.id,
    amount: 400000,
    payerMemberId: ids[1],
    splitMode: "equal",
    shares: ids.map((memberId) => ({ memberId })),
    occurredAt: "2026-12-12T03:00:00Z",
    categoryId: catId("Ăn uống", "expense"),
  });
  repoCalls.length = 0; // the seeding above is not Home's
  await renderRouter("./app", { initialUrl: "/" }); // renderRouter makes all timers fake
  const start = Date.now();
  await screen.findByTestId("screen-overview");
  await waitFor(() => expect(screen.queryByTestId("overview-skeleton")).toBeNull());
  await settle();
  // Home's prefetch timer has not fired yet: the fake clock is still before PREFETCH_AFTER_PAINT_MS.
  expect(Date.now() - start).toBeLessThan(PREFETCH_AFTER_PAINT_MS);
}

async function runPrefetch() {
  await act(async () => jest.advanceTimersByTime(PREFETCH_AFTER_PAINT_MS));
  await settle();
}

describe("Home prefetch (#1056)", () => {
  it("reads no groups, day or Lịch sử page before the delay after the first paint", async () => {
    await openHome();
    // Home itself reads the group list once (recent rows need each group's currency); that read is shared.
    expect(countCalls("Group.listGroups")).toBe(1);
    expect(countCalls("GroupExpense.getExpensesForDay")).toBe(0);
    // Home's recent list reads one history page itself; the Lịch sử first read also lists the unconverted rows.
    expect(countCalls("GroupExpense.myUnconvertedInRange")).toBe(0);
  });

  it("after the delay, reads groups, today's day and the first Lịch sử page once each", async () => {
    await openHome();
    repoCalls.length = 0;
    await runPrefetch();
    // The group list is already cached by Home; only the Lịch sử first read lists groups itself.
    expect(countCalls("Group.listGroups")).toBe(1);
    expect(countCalls("GroupExpense.getExpensesForDay")).toBe(1);
    expect(countCalls("Transaction.listHistoryPage")).toBe(1);
    expect(countCalls("GroupExpense.myUnconvertedInRange")).toBe(1);
  });

  it("opening the day popup renders today's rows with no read of its own day or the groups", async () => {
    await openHome();
    await runPrefetch();
    repoCalls.length = 0;
    await fireEvent.press(screen.getByTestId("home-day-12"));
    await waitFor(() => expect(screen.getByTestId("day-sheet-summary")).toHaveTextContent(/1 khoản/));
    await settle();
    expect(countCalls("Group.listGroups")).toBe(0);
    // Only the two neighbouring days are warmed; today's day came from the cache.
    expect(countCalls("GroupExpense.getExpensesForDay")).toBe(2);
  });

  it("mounting Lịch sử with the default filters renders from the prefetched page", async () => {
    await openHome();
    await runPrefetch();
    repoCalls.length = 0;
    await fireEvent.press(screen.getByTestId("bottom-tab-history"));
    expect(await screen.findByTestId("history-day-2026-12-12")).toBeTruthy();
    await settle();
    expect(countCalls("Transaction.listHistoryPage")).toBe(0);
    expect(countCalls("GroupExpense.myUnconvertedInRange")).toBe(0);
    expect(countCalls("Group.listGroups")).toBe(0);
  });

  it("the day popup names and the group fx come from one listGroups call", async () => {
    await openHome();
    // No prefetch ran: Home's own read and the popup's names share one listGroups call.
    await fireEvent.press(screen.getByTestId("home-day-12"));
    await waitFor(() => expect(screen.getByTestId("day-sheet-summary")).toHaveTextContent(/1 khoản/));
    await waitFor(() => expect(screen.getAllByTestId(/^day-sheet-sub-/)[0]).toHaveTextContent("Đà Lạt · An trả"));
    await settle();
    expect(countCalls("Group.listGroups")).toBe(1);
  });
});
