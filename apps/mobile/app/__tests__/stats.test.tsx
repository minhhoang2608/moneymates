import * as safeArea from "react-native-safe-area-context";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import * as RN from "react-native";
import { StyleSheet } from "react-native";
import { holeDiameter } from "@/components/stats/donutTotalLayout";
import { fireEvent, renderRouter, screen, waitFor, within } from "expo-router/testing-library";

import { createGroupExpenseRepository, createGroupRepository, createTransactionRepository } from "@/db/repositories";
import type { AnyDb } from "@/db/seed";
import { openTestDb } from "@/db/testing/testDb";
import { chartColors, lightColors } from "@/theme/tokens";
import { catId, countLiveRows, seedHiddenRows } from "@/testing/repoTestUtils";

jest.mock("@expo-google-fonts/inter", () => ({ useFonts: () => [true, null] }));
jest.mock("@/db/DatabaseProvider", () => ({
  DatabaseProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@/db/client", () => {
  const db = new Proxy({}, { get: (_t, key) => (global.__STATS_TEST_DB__ as never)[key] });
  return { db };
});

declare global {
  var __STATS_TEST_DB__: object;
}

let file: string;

beforeEach(() => {
  // Fake only Date: "now" is Sat 15/11/2025 12:00 VN.
  jest.useFakeTimers({
    now: new Date("2025-11-15T05:00:00Z"),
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
  file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "mm-stats-")), "test.db");
  global.__STATS_TEST_DB__ = openTestDb(file).db;
});
afterEach(() => jest.useRealTimers());

const repo = () => createTransactionRepository(global.__STATS_TEST_DB__ as unknown as AnyDb);

/** A group of 4 (me + 3), created once per test, so my equal share of a group expense is a quarter. */
let groupMemo: { id: string; ids: string[] } | null = null;
async function theGroup() {
  const db = global.__STATS_TEST_DB__ as unknown as AnyDb;
  if (!groupMemo) {
    const g = await createGroupRepository(db).createGroup({ name: "Đà Lạt", members: ["An", "Bình", "Chi"] });
    groupMemo = { id: g.id, ids: g.members.map((m) => m.id) };
  }
  return groupMemo;
}
beforeEach(() => {
  groupMemo = null;
});

/** Adds a group expense whose total is 4 × `share`, so MY share is exactly `share`. */
const add = async (share: number, occurredAt: string, _type: "expense" = "expense", cat = "Ăn uống") => {
  const g = await theGroup();
  return createGroupExpenseRepository(global.__STATS_TEST_DB__ as unknown as AnyDb).createGroupExpense({
    groupId: g.id,
    amount: share * 4,
    payerMemberId: g.ids[1],
    splitMode: "equal",
    shares: g.ids.map((memberId) => ({ memberId })),
    occurredAt,
    categoryId: catId(cat, "expense"),
  });
};

/** Personal rows are hidden in v1.1: they must not reach any total. */
const addPersonal = (amount: number, occurred_at: string, type: "expense" | "income" = "expense") =>
  repo().create({
    type,
    amount,
    occurred_at,
    note: "",
    category_id: catId(type === "expense" ? "Ăn uống" : "Lương", type),
  });

const text = (id: string) => screen.getByTestId(id).props.children;

async function renderStats() {
  await renderRouter("./app", { initialUrl: "/stats" });
  await screen.findByTestId("screen-stats");
}

function mockWindow(width: number, height: number, fontScale: number) {
  jest.spyOn(RN.Dimensions, "get").mockReturnValue({ width, height, scale: 2, fontScale });
}

describe("Thống kê screen", () => {
  afterEach(() => jest.restoreAllMocks());

  it("AC1 #1021: an 8-digit total shrinks and stays inside the ring hole", async () => {
    await add(14_763_678, "2025-11-05T03:00:00Z");
    await renderStats();
    await waitFor(() => expect(text("stats-total")).toBe("14.763.678đ"));
    const style = StyleSheet.flatten(screen.getByTestId("stats-total").props.style);
    expect(style.fontSize).toBeLessThan(15);
    expect(style.maxWidth).toBeLessThan(holeDiameter());
  });

  it("AC1 #1021: shrinks further at font scale 1.3", async () => {
    mockWindow(320, 640, 1.3);
    await add(14_763_678, "2025-11-05T03:00:00Z");
    await renderStats();
    await waitFor(() => expect(text("stats-total")).toBe("14.763.678đ"));
    const style = StyleSheet.flatten(screen.getByTestId("stats-total").props.style);
    expect(style.fontSize * 1.3 * 0.6 * 11).toBeLessThanOrEqual(holeDiameter());
  });

  it("AC2 #1021: a small total keeps the design size", async () => {
    mockWindow(411, 891, 1);
    await add(250_000, "2025-11-05T03:00:00Z");
    await renderStats();
    await waitFor(() => expect(text("stats-total")).toBe("250.000đ"));
    expect(StyleSheet.flatten(screen.getByTestId("stats-total").props.style).fontSize).toBe(15);
  });

  it("keeps the header below the status bar", async () => {
    jest.spyOn(safeArea, "useSafeAreaInsets").mockReturnValue({ top: 30, bottom: 0, left: 0, right: 0 });
    await renderStats();
    expect(screen.getByTestId("screen-header")).toHaveStyle({ paddingTop: 30, height: 94 });
  });

  it("AC1: shows Nov expense total 500.000đ with Ăn uống first", async () => {
    await add(300_000, "2025-11-05T03:00:00Z");
    await add(200_000, "2025-11-06T03:00:00Z", "expense", "Di chuyển");
    await renderStats();
    await waitFor(() => expect(text("stats-total")).toBe("500.000đ"));
    expect(screen.getByTestId("stats-category-0")).toHaveTextContent(/Ăn uống/);
    expect(screen.getByTestId("stats-category-1")).toHaveTextContent(/Di chuyển/);
  });

  it("AC2: counts only my group share and ignores personal rows", async () => {
    await addPersonal(300_000, "2025-11-05T03:00:00Z");
    await add(250_000, "2025-11-10T03:00:00Z");
    await renderStats();
    await waitFor(() => expect(text("stats-total")).toBe("250.000đ"));
    expect(screen.getByTestId("stats-category-0")).toHaveTextContent(/100%/);
    expect(screen.getByTestId("stats-category-0")).not.toHaveTextContent(/250\.000đ/);
    expect(text("stats-group-share")).toBe("Chỉ tính phần của bạn trong các nhóm.");
  });

  it("AC1/AC3: colours follow the category, not the rank, and the layout is a row", async () => {
    await add(300_000, "2025-11-05T03:00:00Z");
    await add(200_000, "2025-11-06T03:00:00Z", "expense", "Di chuyển");
    await renderStats();
    await waitFor(() => expect(text("stats-total")).toBe("500.000đ"));
    expect(screen.getByTestId("stats-dot-0")).toHaveStyle({ backgroundColor: chartColors[1] });
    expect(screen.getByTestId("stats-dot-1")).toHaveStyle({ backgroundColor: chartColors[2] });
    expect(screen.getByTestId("stats-donut-0")).toBeTruthy();
    expect(screen.getByTestId("stats-donut-1")).toBeTruthy();
    expect(screen.getByTestId("stats-category-0")).toHaveTextContent("Ăn uống60%");
    expect(screen.getByTestId("stats-donut-row")).toHaveStyle({ flexDirection: "row" });
  });

  it("AC2: the current month bar has the gradient, the others the soft tint", async () => {
    await add(300_000, "2025-11-05T03:00:00Z");
    await renderStats();
    await waitFor(() => expect(text("stats-total")).toBe("300.000đ"));
    const bar = screen.getByTestId("stats-trend-bar-5");
    expect(within(bar).getByTestId("stats-trend-current-gradient")).toBeTruthy();
    expect(screen.getByTestId("stats-trend-bar-4")).toHaveStyle({ backgroundColor: lightColors.primarySoft });
    expect(screen.getAllByTestId("stats-trend-current-gradient")).toHaveLength(1);
  });

  it("AC1: no Chi / Thu switch, no Tổng thu, and a hidden income row is ignored", async () => {
    await addPersonal(25_000_000, "2025-11-01T03:00:00Z", "income");
    await add(250_000, "2025-11-10T03:00:00Z");
    await renderStats();
    await waitFor(() => expect(text("stats-total")).toBe("250.000đ"));
    expect(screen.queryByTestId("stats-kind-income")).toBeNull();
    expect(screen.queryByTestId("stats-kind-expense")).toBeNull();
    expect(screen.queryByText(/Tổng thu/)).toBeNull();
    expect(screen.queryByText("Thu")).toBeNull();
    expect(screen.getByText("Tổng chi")).toBeTruthy();
    expect(screen.queryByText(/25\.000\.000đ/)).toBeNull();
  });

  it("AC4: hidden personal, income and money-source rows do not crash the screen and are not deleted", async () => {
    const db = global.__STATS_TEST_DB__ as unknown as AnyDb;
    await seedHiddenRows(db);
    const before = await countLiveRows(db);
    await renderStats();
    await screen.findByTestId("stats-empty");
    expect(await countLiveRows(db)).toEqual(before);
  });

  it("AC4: trend shows 6 bars T6..T11 with empty months at 0", async () => {
    await add(8_450_000, "2025-11-05T03:00:00Z");
    await renderStats();
    await screen.findByTestId("stats-trend-bar-5");
    expect(screen.getAllByTestId(/^stats-trend-bar-\d/)).toHaveLength(6);
    for (const l of ["T6", "T7", "T8", "T9", "T10", "T11"]) expect(screen.getByText(l)).toBeTruthy();
    expect(screen.getByText("8,45")).toBeTruthy();
    expect(screen.getAllByText("0")).toHaveLength(5);
  });

  it("AC5: picking Tháng 10 updates the breakdown", async () => {
    await add(300_000, "2025-11-05T03:00:00Z");
    await add(120_000, "2025-10-05T03:00:00Z", "expense", "Di chuyển");
    await renderStats();
    await waitFor(() => expect(text("stats-total")).toBe("300.000đ"));
    await fireEvent.press(screen.getByTestId("stats-month-button"));
    await fireEvent.press(await screen.findByTestId("stats-pick-month-2025-10"));
    await waitFor(() => expect(text("stats-total")).toBe("120.000đ"));
    expect(screen.getByTestId("stats-category-0")).toHaveTextContent(/Di chuyển/);
    expect(screen.getByText("Tháng 10 ▾")).toBeTruthy();
  });

  it("AC6: an empty month shows the empty state but keeps the 6-month trend", async () => {
    await add(300_000, "2025-11-05T03:00:00Z");
    await renderStats();
    await waitFor(() => expect(text("stats-total")).toBe("300.000đ"));
    await fireEvent.press(screen.getByTestId("stats-month-button"));
    await fireEvent.press(await screen.findByTestId("stats-pick-month-2025-09"));
    await screen.findByTestId("stats-empty");
    expect(screen.getAllByTestId(/^stats-trend-bar-\d/)).toHaveLength(6);
    expect(screen.queryByTestId("stats-breakdown")).toBeNull();
    expect(screen.queryByTestId("stats-total")).toBeNull();
  });

  it("a new month without expenses still shows the earlier months in the trend", async () => {
    await add(8_450_000, "2025-10-05T03:00:00Z");
    await renderStats();
    await screen.findByTestId("stats-empty");
    expect(screen.getByText("8,45")).toBeTruthy();
  });

  it("opens on the month in the link and ignores an unknown one", async () => {
    await add(120_000, "2025-10-05T03:00:00Z");
    const { unmount } = await renderRouter("./app", { initialUrl: "/stats?month=2025-10" });
    await waitFor(() => expect(text("stats-total")).toBe("120.000đ"));
    expect(screen.getByText("Tháng 10 ▾")).toBeTruthy();
    await unmount();
    await renderRouter("./app", { initialUrl: "/stats?month=abc" });
    expect(await screen.findByText("Tháng 11 ▾")).toBeTruthy();
  });
});
