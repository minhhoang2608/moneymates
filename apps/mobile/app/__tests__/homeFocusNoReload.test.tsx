import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { act, fireEvent, renderRouter, screen, waitFor } from "expo-router/testing-library";

import { queryClient } from "@/api/QueryProvider";
import { createGroupRepository } from "@/db/repositories";
import type { AnyDb } from "@/db/seed";
import { openTestDb } from "@/db/testing/testDb";
import { countCalls, repoCalls } from "@/testing/repoCalls";
import { useDataVersion } from "@/stores/dataVersion";

jest.mock("@/db/repositories", () =>
  require("@/testing/repoCalls").spiedRepositories(jest.requireActual("@/db/repositories")),
);
jest.mock("@expo-google-fonts/inter", () => ({ useFonts: () => [true, null] }));
jest.mock("@/db/DatabaseProvider", () => ({
  DatabaseProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@/db/client", () => {
  const db = new Proxy({}, { get: (_t, key) => (global.__HOME_FOCUS_TEST_DB__ as never)[key] });
  return { db };
});

declare global {
  var __HOME_FOCUS_TEST_DB__: object;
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
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "mm-homefocus-")), "test.db");
  global.__HOME_FOCUS_TEST_DB__ = openTestDb(file).db;
});

afterEach(() => jest.useRealTimers());

/** Lets pending promises, effects and state updates run (the test database is synchronous). */
async function settle() {
  for (let i = 0; i < 15; i++) await act(async () => {});
}

/** The reads Home's focus loader makes (overview, profile, alert setting, group count). */
const HOME_READS = ["Profile.getProfile", "Preferences.getAlertOverLastMonth", "Group.countGroups"];

async function openHome() {
  await createGroupRepository(global.__HOME_FOCUS_TEST_DB__ as unknown as AnyDb).createGroup({
    name: "Đà Lạt",
    members: ["An", "Bình"],
  });
  await renderRouter("./app", { initialUrl: "/" });
  await screen.findByTestId("screen-overview");
  await waitFor(() => expect(screen.queryByTestId("overview-skeleton")).toBeNull());
  await settle();
}

async function leaveAndReturn() {
  await fireEvent.press(screen.getByTestId("bottom-tab-profile"));
  await screen.findByTestId("screen-profile");
  await fireEvent.press(screen.getByTestId("bottom-tab-home"));
  await screen.findByTestId("screen-overview");
  await settle();
}

describe("Home focus without data changes (#1056)", () => {
  it("returning to Home with unchanged data makes no repository read", async () => {
    await openHome();
    for (const read of HOME_READS) expect(countCalls(read)).toBeGreaterThan(0);

    await fireEvent.press(screen.getByTestId("bottom-tab-profile"));
    await screen.findByTestId("screen-profile");
    repoCalls.length = 0;
    await fireEvent.press(screen.getByTestId("bottom-tab-home"));
    await screen.findByTestId("screen-overview");
    await settle();

    for (const read of HOME_READS) expect(countCalls(read)).toBe(0);
    expect(countCalls("Group.listGroups")).toBe(0);
    // useHomeMonth: the same data version invalidates nothing, so no month query runs.
    expect(countCalls("Settlement.totalReceivable")).toBe(0);
    expect(repoCalls.filter((c) => /^(GroupExpense|Settlement|Transaction)\./.test(c))).toEqual([]);
  });

  it("makes no read on a second return either", async () => {
    await openHome();
    await leaveAndReturn();
    repoCalls.length = 0;
    await leaveAndReturn();
    // Only the Profile tab itself may read a profile; Home reads nothing.
    expect(countCalls("Preferences.getAlertOverLastMonth")).toBe(0);
    expect(countCalls("Group.countGroups")).toBe(0);
    expect(countCalls("GroupExpense.getYearMonthTotals")).toBe(0);
  });

  it("a write (data version bump) makes Home reload exactly once on the next focus", async () => {
    await openHome();
    await fireEvent.press(screen.getByTestId("bottom-tab-profile"));
    await screen.findByTestId("screen-profile");
    await act(async () => useDataVersion.getState().bump());
    repoCalls.length = 0;
    await fireEvent.press(screen.getByTestId("bottom-tab-home"));
    await screen.findByTestId("screen-overview");
    await settle();
    expect(countCalls("Group.countGroups")).toBe(1);
    expect(countCalls("Preferences.getAlertOverLastMonth")).toBe(1);
    // useHomeMonth: a bumped data version invalidates the month queries once.
    expect(countCalls("Settlement.totalReceivable")).toBe(1);

    repoCalls.length = 0;
    await leaveAndReturn();
    expect(countCalls("Group.countGroups")).toBe(0);
    expect(countCalls("Settlement.totalReceivable")).toBe(0);
  });
});
