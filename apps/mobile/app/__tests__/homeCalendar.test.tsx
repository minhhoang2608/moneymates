import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { PanResponder } from "react-native";
import { act, fireEvent, renderRouter, screen, waitFor, within } from "expo-router/testing-library";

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
  const db = new Proxy({}, { get: (_t, key) => (global.__HOME_CAL_TEST_DB__ as never)[key] });
  return { db };
});

declare global {
  var __HOME_CAL_TEST_DB__: object;
}

beforeEach(() => {
  // Fake only Date: "now" is Sat 12/12/2026 12:00 VN.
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
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "mm-homecal-")), "test.db");
  global.__HOME_CAL_TEST_DB__ = openTestDb(file).db;
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

const db = () => global.__HOME_CAL_TEST_DB__ as unknown as AnyDb;

/** A group expense of 4 × `share` split equally with three others, so MY share is `share`. */
async function seed(entries: [number, string][]) {
  const g = await createGroupRepository(db()).createGroup({ name: "Đà Lạt", members: ["An", "Bình", "Chi"] });
  const ids = g.members.map((m) => m.id);
  for (const [share, occurredAt] of entries) {
    await createGroupExpenseRepository(db()).createGroupExpense({
      groupId: g.id,
      amount: share * 4,
      payerMemberId: ids[1],
      splitMode: "equal",
      shares: ids.map((memberId) => ({ memberId })),
      occurredAt,
      categoryId: catId("Ăn uống", "expense"),
    });
  }
}

async function renderHome() {
  await renderRouter("./app", { initialUrl: "/" });
  await screen.findByTestId("screen-overview");
}

const text = (id: string) => screen.getByTestId(id).props.children;
const dayText = (d: number) => within(screen.getByTestId(`home-day-${d}`));

const DEC_AND_JAN: [number, string][] = [
  [120_000, "2026-12-05T03:00:00Z"],
  [1_200_000, "2026-12-06T03:00:00Z"],
  [300_000, "2027-01-10T03:00:00Z"],
];

describe("Home month calendar", () => {
  it("AC1: day cells show short amounts and the header shows the month total and tiles", async () => {
    await seed(DEC_AND_JAN);
    await renderHome();
    await waitFor(() => expect(text("overview-expense")).toBe("1.320.000đ"));
    expect(dayText(5).getByText("120k")).toBeTruthy();
    expect(dayText(6).getByText("1,2tr")).toBeTruthy();
    expect(screen.getByLabelText("Ngày 5 tháng 12, phần của bạn 120k")).toBeTruthy();
    expect(screen.getByLabelText("Ngày 7 tháng 12, chưa có khoản chi")).toBeTruthy();
    expect(screen.getByText("Còn được nhận")).toBeTruthy();
    expect(screen.getByText("Tháng trước đã chi")).toBeTruthy();
    expect(text("overview-receivable")).toMatch(/đ$/);
    expect(text("overview-last-expense")).toBe("0đ");
    expect(screen.getByTestId("home-subtitle")).toHaveTextContent("Đã chi · phần của bạn trong 1 nhóm");
  });

  it("lays out December 2026 Monday first with one blank before the 1st", async () => {
    await renderHome();
    const grid = screen.getByTestId("home-calendar-grid");
    const weekdays = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];
    for (const w of weekdays) expect(within(grid).getByText(w)).toBeTruthy();
    expect(within(grid).getAllByTestId(/^home-day-/)).toHaveLength(31);
    expect(grid.children).toHaveLength(7 + 1 + 31);
  });

  it("AC2: the › button shows January 2027", async () => {
    await seed(DEC_AND_JAN);
    await renderHome();
    await waitFor(() => expect(text("overview-expense")).toBe("1.320.000đ"));
    await fireEvent.press(screen.getByTestId("home-next-month"));
    await screen.findByText("Tháng 1/2027");
    await waitFor(() => expect(text("overview-expense")).toBe("300.000đ"));
    expect(dayText(10).getByText("300k")).toBeTruthy();
    expect(text("overview-last-expense")).toBe("1.320.000đ");
  });

  it("AC2: swiping left on the grid shows January 2027 and swiping right goes back", async () => {
    await seed(DEC_AND_JAN);
    const create = jest.spyOn(PanResponder, "create");
    await renderHome();
    await waitFor(() => expect(text("overview-expense")).toBe("1.320.000đ"));
    const release = () =>
      (create.mock.calls.at(-1)![0] as { onPanResponderRelease: (e: unknown, g: unknown) => void })
        .onPanResponderRelease;
    await act(async () => release()({}, { dx: -90, dy: 6 }));
    await screen.findByText("Tháng 1/2027");
    await waitFor(() => expect(text("overview-expense")).toBe("300.000đ"));
    // Short or mostly vertical drags do nothing.
    await act(async () => release()({}, { dx: -30, dy: 0 }));
    await act(async () => release()({}, { dx: 80, dy: 120 }));
    expect(screen.getByText("Tháng 1/2027")).toBeTruthy();
    await act(async () => release()({}, { dx: 90, dy: 0 }));
    await screen.findByText("Tháng 12/2026");
  });

  it("AC2: the month name opens the picker and 01/2027 shows January 2027", async () => {
    await seed(DEC_AND_JAN);
    await renderHome();
    await waitFor(() => expect(text("overview-expense")).toBe("1.320.000đ"));
    await fireEvent.press(screen.getByTestId("home-month-title"));
    expect(await screen.findByText("Chọn tháng")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("month-picker-next-year"));
    await waitFor(() => expect(text("month-picker-year")).toBe(2027));
    await waitFor(() => expect(within(screen.getByTestId("month-picker-2027-01")).getByText("300k")).toBeTruthy());
    await fireEvent.press(screen.getByTestId("month-picker-2027-01"));
    await screen.findByText("Tháng 1/2027");
    await waitFor(() => expect(text("overview-expense")).toBe("300.000đ"));
    await waitFor(() => expect(screen.queryByTestId("month-picker-layer")).toBeNull());
  });

  it("the picker shows my share per month of the year", async () => {
    await seed(DEC_AND_JAN);
    await renderHome();
    await fireEvent.press(screen.getByTestId("home-month-title"));
    await waitFor(() => expect(within(screen.getByTestId("month-picker-2026-12")).getByText("1,3tr")).toBeTruthy());
    expect(within(screen.getByTestId("month-picker-2026-11")).getByText("0đ")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("month-picker-prev-year"));
    await waitFor(() => expect(text("month-picker-year")).toBe(2025));
  });

  it("outlines today and mutes the days after it", async () => {
    await renderHome();
    const style = (d: number) => {
      const flat = (s: unknown): Record<string, unknown> =>
        Array.isArray(s) ? Object.assign({}, ...s.map(flat)) : ((s as Record<string, unknown>) ?? {});
      return flat(screen.getByTestId(`home-day-${d}`).props.style);
    };
    await waitFor(() => expect(style(12).borderColor).not.toBe("transparent"));
    expect(style(11).borderColor).toBe("transparent");
  });

  it("AC4: with no group the calendar is empty and the start-a-group card opens group creation", async () => {
    await renderHome();
    await waitFor(() => expect(screen.getByText("Bắt đầu bằng một nhóm")).toBeTruthy());
    // The card sits directly under the calendar, before the other sections.
    const order = JSON.stringify(screen.toJSON());
    const start = order.indexOf("home-start-group");
    expect(start).toBeGreaterThan(order.indexOf("home-day-1"));
    const recent = order.indexOf("overview-recent");
    if (recent !== -1) expect(start).toBeLessThan(recent);
    expect(text("overview-expense")).toBe("0đ");
    expect(text("overview-receivable")).toBe("0đ");
    expect(text("overview-last-expense")).toBe("0đ");
    expect(screen.getByTestId("home-subtitle")).toHaveTextContent("Đã chi · chưa có nhóm nào");
    expect(screen.queryByText(/\d+k$/)).toBeNull();
    await fireEvent.press(screen.getByTestId("home-create-group"));
    await waitFor(() => expect(screen).toHavePathname("/group/edit"));
  });

  it("the start-a-group card is hidden once a group exists", async () => {
    await seed([]);
    await renderHome();
    await screen.findByTestId("overview-recent");
    await waitFor(() => expect(screen.getByTestId("home-subtitle")).toHaveTextContent(/1 nhóm/));
    expect(screen.queryByText("Bắt đầu bằng một nhóm")).toBeNull();
  });

  it("never calls the network", async () => {
    const fetchSpy = jest.fn();
    (global as { fetch: unknown }).fetch = fetchSpy;
    await seed(DEC_AND_JAN);
    await renderHome();
    await waitFor(() => expect(text("overview-expense")).toBe("1.320.000đ"));
    await fireEvent.press(screen.getByTestId("home-next-month"));
    await screen.findByText("Tháng 1/2027");
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
