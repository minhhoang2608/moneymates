import fs from "node:fs";
import { chartColors } from "@/theme/tokens";
import os from "node:os";
import path from "node:path";

import { StyleSheet } from "react-native";
import { act, fireEvent, renderRouter, screen, waitFor, within } from "expo-router/testing-library";

import {
  createGroupExpenseRepository,
  createGroupRepository,
  createPreferencesRepository,
  createTransactionRepository,
} from "@/db/repositories";
import type { AnyDb } from "@/db/seed";
import { openTestDb } from "@/db/testing/testDb";
import { catId, countLiveRows, seedHiddenRows } from "@/testing/repoTestUtils";
import { queryClient } from "@/api/QueryProvider";
import { useThemeStore } from "@/stores/theme";
import { camera, lightColors, tokensFor } from "@/theme/tokens";

jest.mock("@expo-google-fonts/inter", () => ({ useFonts: () => [true, null] }));
jest.mock("@/db/DatabaseProvider", () => ({
  DatabaseProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@/db/client", () => {
  const db = new Proxy({}, { get: (_t, key) => (global.__OVERVIEW_TEST_DB__ as never)[key] });
  return { db };
});

declare global {
  var __OVERVIEW_TEST_DB__: object;
}

let file: string;

beforeEach(() => {
  // Fake only Date: "now" is Sun 22/11/2026 12:00 VN.
  jest.useFakeTimers({
    now: new Date("2026-11-22T05:00:00Z"),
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
  file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "mm-overview-")), "test.db");
  global.__OVERVIEW_TEST_DB__ = openTestDb(file).db;
});
afterEach(() => jest.useRealTimers());

const repo = () => createTransactionRepository(global.__OVERVIEW_TEST_DB__ as unknown as AnyDb);

let groupMemo: { id: string; ids: string[] } | null = null;
beforeEach(() => {
  groupMemo = null;
});
async function theGroup() {
  if (!groupMemo) {
    const g = await createGroupRepository(global.__OVERVIEW_TEST_DB__ as unknown as AnyDb).createGroup({
      name: "Đà Lạt",
      members: ["An", "Bình", "Chi"],
    });
    groupMemo = { id: g.id, ids: g.members.map((m) => m.id) };
  }
  return groupMemo;
}

/** Group expense of 4 × `share` split equally between me and 3 others, so MY share is `share`. */
const add = async (share: number, occurredAt: string, cat = "Ăn uống") => {
  const g = await theGroup();
  return createGroupExpenseRepository(global.__OVERVIEW_TEST_DB__ as unknown as AnyDb).createGroupExpense({
    groupId: g.id,
    amount: share * 4,
    payerMemberId: g.ids[1],
    splitMode: "equal",
    shares: g.ids.map((memberId) => ({ memberId })),
    occurredAt,
    categoryId: catId(cat, "expense"),
  });
};

const text = (id: string) => screen.getByTestId(id).props.children;

async function renderOverview() {
  await renderRouter("./app", { initialUrl: "/" });
  await screen.findByTestId("screen-overview");
}

describe("Tổng quan screen", () => {
  it("shows the Nhập tay / Voice / Chụp bill row and opens manual entry", async () => {
    await add(50_000, "2026-11-05T03:00:00Z");
    await renderOverview();
    await screen.findByTestId("overview-recent");
    for (const id of ["manual", "voice", "bill"]) expect(screen.getByTestId(`overview-entry-${id}`)).toBeTruthy();
    const style = StyleSheet.flatten(screen.getByTestId("overview-entry-manual").props.style);
    expect(style.borderColor).toBe(lightColors.border);
    await fireEvent.press(screen.getByTestId("overview-entry-manual"));
    await screen.findByTestId("amount-input");
  });

  it("AC1: shows the monthly expense and no income tile", async () => {
    await add(50_000, "2026-11-05T03:00:00Z");
    await add(150_000, "2026-11-06T03:00:00Z");
    await repo().create({
      type: "income",
      amount: 25_000_000,
      occurred_at: "2026-11-01T03:00:00Z",
      note: "",
      category_id: catId("Lương", "income"),
    });
    await renderOverview();
    await waitFor(() => expect(text("overview-expense")).toBe("200.000đ"));
    // Personal income is hidden in v1.1: no tile, no "Thu" label, and the row is untouched.
    expect(screen.queryByTestId("overview-income")).toBeNull();
    expect(screen.queryByText("Thu")).toBeNull();
    expect(screen.getByText("Tháng 11/2026")).toBeTruthy();
  });

  it("AC4: hidden personal, income and money-source rows do not crash the screen and are not deleted", async () => {
    const db = global.__OVERVIEW_TEST_DB__ as unknown as AnyDb;
    await seedHiddenRows(db);
    const before = await countLiveRows(db);
    await renderOverview();
    await screen.findByTestId("overview-recent");
    expect(screen.queryByText(/Nguồn tiền/)).toBeNull();
    expect(await countLiveRows(db)).toEqual(before);
  });

  it("AC2: banner shows above 20% and is absent otherwise", async () => {
    await add(10_000_000, "2026-10-05T03:00:00Z");
    await add(12_500_000, "2026-11-05T03:00:00Z");
    await renderOverview();
    expect(await screen.findByTestId("overview-banner")).toBeTruthy();
    expect(screen.getByText(/cao hơn tháng trước 25%/)).toBeTruthy();
  });

  it("AC4: the alert toggle off hides the banner", async () => {
    const prefs = createPreferencesRepository(global.__OVERVIEW_TEST_DB__ as unknown as AnyDb);
    await add(1_000_000, "2026-10-05T03:00:00Z");
    await add(1_250_000, "2026-11-05T03:00:00Z");
    await prefs.setAlertOverLastMonth(false);
    await renderOverview();
    await waitFor(() => expect(text("overview-expense")).toBe("1.250.000đ"));
    expect(screen.queryByTestId("overview-banner")).toBeNull();
  });

  it("AC4: banner shows up with the toggle on", async () => {
    const prefs = createPreferencesRepository(global.__OVERVIEW_TEST_DB__ as unknown as AnyDb);
    await add(1_000_000, "2026-10-05T03:00:00Z");
    await add(1_250_000, "2026-11-05T03:00:00Z");
    await prefs.setAlertOverLastMonth(true);
    await renderOverview();
    expect(await screen.findByTestId("overview-banner")).toBeTruthy();
    expect(screen.getByText(/cao hơn tháng trước 25%/)).toBeTruthy();
  });

  it("AC2: no banner at +10%", async () => {
    await add(10_000_000, "2026-10-05T03:00:00Z");
    await add(11_000_000, "2026-11-05T03:00:00Z");
    await renderOverview();
    await waitFor(() => expect(text("overview-expense")).toBe("11.000.000đ"));
    expect(screen.queryByTestId("overview-banner")).toBeNull();
  });

  it("AC3: five recent rows; pressing one opens the detail", async () => {
    const ids: string[] = [];
    for (let i = 1; i <= 7; i++) ids.push((await add(i * 1000, `2026-11-0${i}T03:00:00Z`)).id);
    await renderOverview();
    await screen.findByTestId(`overview-open-${ids[6]}`);
    expect(screen.getAllByTestId(/^overview-open-/)).toHaveLength(5);
    await fireEvent.press(screen.getByTestId(`overview-open-${ids[6]}`));
    await screen.findByTestId("screen-transaction-detail");
  });

  it("AC4: legend ordered by amount", async () => {
    await add(300_000, "2026-11-02T03:00:00Z", "Mua sắm");
    await add(500_000, "2026-11-03T03:00:00Z", "Ăn uống");
    await add(400_000, "2026-11-04T03:00:00Z", "Di chuyển");
    await renderOverview();
    await screen.findByTestId("overview-top-0");
    const legend = screen.getAllByTestId(/^overview-top-\d/);
    expect(legend).toHaveLength(3);
    expect(screen.getByTestId("overview-top-0")).toHaveTextContent(/^Ăn uống/);
    expect(screen.getByTestId("overview-top-1")).toHaveTextContent(/^Di chuyển/);
    expect(screen.getByTestId("overview-top-2")).toHaveTextContent(/^Mua sắm/);
  });

  it("AC1: category colours follow the category, not the rank", async () => {
    await add(500_000, "2026-11-03T03:00:00Z", "Ăn uống");
    await add(400_000, "2026-11-04T03:00:00Z", "Di chuyển");
    await renderOverview();
    await screen.findByTestId("overview-top-0");
    expect(screen.getByTestId("overview-top-dot-0")).toHaveStyle({ backgroundColor: chartColors[1] });
    expect(screen.getByTestId("overview-top-dot-1")).toHaveStyle({ backgroundColor: chartColors[2] });
    expect(screen.getByTestId("overview-top-bar-0")).toHaveStyle({ backgroundColor: chartColors[1] });
    expect(screen.getByTestId("overview-top-bar-1")).toHaveStyle({ backgroundColor: chartColors[2] });
  });

  it("AC5: empty database shows zero, empty state and no banner", async () => {
    await renderOverview();
    expect(await screen.findByText("Chưa có khoản chi nào")).toBeTruthy();
    expect(text("overview-expense")).toBe("0đ");
    expect(screen.queryByTestId("overview-banner")).toBeNull();
  });

  it("the Thống kê link opens the stats screen", async () => {
    await add(50_000, "2026-11-05T03:00:00Z");
    await renderOverview();
    await fireEvent.press(await screen.findByTestId("overview-stats-link"));
    await screen.findByTestId("screen-stats");
  });

  it("a month without expenses still shows the Thống kê link", async () => {
    await add(50_000, "2026-10-05T03:00:00Z");
    await renderOverview();
    expect(await screen.findByTestId("overview-top-empty")).toHaveTextContent("Chưa có khoản chi trong tháng này");
    await fireEvent.press(screen.getByTestId("overview-stats-link"));
    await screen.findByTestId("screen-stats");
  });

  it("a month with only income still shows the Thống kê link", async () => {
    await repo().create({
      type: "income",
      amount: 25_000_000,
      occurred_at: "2026-11-01T03:00:00Z",
      note: "",
      category_id: catId("Lương", "income"),
    });
    await renderOverview();
    await screen.findByTestId("overview-top-empty");
    expect(screen.getByTestId("overview-stats-link")).toBeTruthy();
  });

  it("the Thống kê link opens the month picked on the overview", async () => {
    await add(50_000, "2026-11-05T03:00:00Z");
    await add(70_000, "2026-10-05T03:00:00Z");
    await renderOverview();
    await waitFor(() => expect(text("overview-expense")).toBe("50.000đ"));
    await fireEvent.press(screen.getByTestId("home-month-title"));
    await fireEvent.press(await screen.findByTestId("month-picker-2026-10"));
    await waitFor(() => expect(text("overview-expense")).toBe("70.000đ"));
    await fireEvent.press(screen.getByTestId("overview-stats-link"));
    await waitFor(() => expect(text("stats-total")).toBe("70.000đ"));
  });

  it("the + button opens the menu and manual entry", async () => {
    await renderOverview();
    await fireEvent.press(screen.getByTestId("bottom-bar-plus"));
    await fireEvent.press(await screen.findByTestId("plus-menu-manual"));
    await waitFor(() => expect(screen.getByTestId("amount-input")).toBeTruthy());
  });

  it("the + menu offers Chụp bill, not a dead button, and opens the bill screen", async () => {
    process.env.EXPO_PUBLIC_E2E = "1";
    try {
      await renderOverview();
      await fireEvent.press(screen.getByTestId("bottom-bar-plus"));
      const bill = await screen.findByTestId("plus-menu-bill");
      expect(bill).not.toBeDisabled();
      await fireEvent.press(bill);
      await screen.findByTestId("screen-bill");
    } finally {
      delete process.env.EXPO_PUBLIC_E2E;
    }
  });

  it("group expense: the total includes my share and shows the group note", async () => {
    const db = global.__OVERVIEW_TEST_DB__ as unknown as AnyDb;
    const g = await createGroupRepository(db).createGroup({ name: "Đà Lạt", members: ["An", "Bình", "Chi"] });
    const ids = g.members.map((m) => m.id);
    await createGroupExpenseRepository(db).createGroupExpense({
      groupId: g.id,
      amount: 1_000_000,
      payerMemberId: ids[1],
      splitMode: "equal",
      shares: ids.map((memberId) => ({ memberId })),
      occurredAt: "2026-11-10T03:00:00Z",
      categoryId: catId("Ăn uống", "expense"),
    });
    await renderOverview();
    await waitFor(() => expect(text("overview-expense")).toBe("250.000đ"));
    expect(screen.getByTestId("home-subtitle")).toHaveTextContent("Đã chi · phần của bạn trong 1 nhóm");
    expect(screen.getByTestId("overview-stats-link")).toBeTruthy();
    expect(screen.queryByTestId("overview-top-empty")).toBeNull();
    expect(screen.getAllByTestId(/^overview-top-\d/)).toHaveLength(1);
    expect(screen.getByTestId("overview-top-0")).toHaveTextContent(/^Ăn uống/);
  });

  it("switching months updates Top danh mục, also between an empty and a group-only month", async () => {
    const db = global.__OVERVIEW_TEST_DB__ as unknown as AnyDb;
    const g = await createGroupRepository(db).createGroup({ name: "Đà Lạt", members: ["An", "Bình", "Chi"] });
    const ids = g.members.map((m) => m.id);
    await createGroupExpenseRepository(db).createGroupExpense({
      groupId: g.id,
      amount: 1_000_000,
      payerMemberId: ids[1],
      splitMode: "equal",
      shares: ids.map((memberId) => ({ memberId })),
      occurredAt: "2026-10-10T03:00:00Z",
      categoryId: catId("Di chuyển", "expense"),
    });
    await renderOverview();
    await screen.findByTestId("overview-top-empty");
    await fireEvent.press(screen.getByTestId("home-month-title"));
    await fireEvent.press(await screen.findByTestId("month-picker-2026-10"));
    await waitFor(() => expect(screen.getByTestId("overview-top-0")).toHaveTextContent(/^Di chuyển/));
    await fireEvent.press(screen.getByTestId("home-month-title"));
    await fireEvent.press(await screen.findByTestId("month-picker-2026-11"));
    await screen.findByTestId("overview-top-empty");
  });

  it("header: the greeting is a 20px bold line above the calendar", async () => {
    await renderOverview();
    const greeting = await screen.findByText(/^Xin chào/);
    const g = StyleSheet.flatten(greeting.props.style);
    expect(g).toMatchObject({ fontSize: 20, color: lightColors.text });
    expect(g.fontFamily).toMatch(/bold/i);
    expect(screen.getByText("Tháng 11/2026")).toBeTruthy();
  });

  it("design: calendar header, tiles, cards and spacing match the CSS", async () => {
    await add(1_000_000, "2026-10-05T03:00:00Z");
    await add(1_250_000, "2026-11-05T03:00:00Z");
    await renderOverview();
    const flat = (el: { props: { style?: unknown } }) =>
      StyleSheet.flatten(el.props.style as never) as Record<string, unknown>;
    await screen.findByTestId("overview-banner");
    const amount = flat(screen.getByTestId("overview-expense"));
    expect(amount).toMatchObject({ fontSize: 32, letterSpacing: -0.5 });
    expect(amount.fontFamily).toMatch(/bold/i);
    const label = flat(screen.getByText("Tháng trước đã chi"));
    expect(label).toMatchObject({ fontSize: 12 });
    const last = screen.getByTestId("overview-last-expense");
    expect(flat(last)).toMatchObject({ fontSize: 16 });
    expect(flat(last.parent as never)).toMatchObject({
      backgroundColor: camera.round,
      borderRadius: 12,
      paddingVertical: 10,
      paddingHorizontal: 12,
      gap: 2,
    });
    expect(flat(screen.getByTestId("overview-banner"))).toMatchObject({
      borderRadius: 14,
      paddingVertical: 10,
      paddingHorizontal: 14,
      gap: 10,
    });
    const pct = screen.getByText("25%");
    expect(flat(pct).fontFamily).toMatch(/bold/i);
    expect(screen.getByText(/cao hơn tháng trước 25%/)).toBeTruthy();
  });

  it("design: card titles 15px, legend 2-column grid with compact amounts, recent rows with top dividers", async () => {
    await add(3_200_000, "2026-11-02T03:00:00Z", "Ăn uống");
    await add(1_800_000, "2026-11-03T03:00:00Z", "Mua sắm");
    await add(1_450_000, "2026-11-04T03:00:00Z", "Di chuyển");
    await add(950_000, "2026-11-05T03:00:00Z", "Lưu trú");
    await renderOverview();
    await screen.findByTestId("overview-top-0");
    const flat = (el: { props: { style?: unknown } }) =>
      StyleSheet.flatten(el.props.style as never) as Record<string, unknown>;
    for (const t of ["Top danh mục", "Khoản chi gần đây"]) {
      const s = flat(screen.getByText(t));
      expect(s.fontSize).toBe(15);
      expect(s.fontFamily).toMatch(/semibold/i);
    }
    expect(screen.getByTestId("overview-top-0")).toHaveTextContent(/3,2tr$/);
    expect(screen.getByTestId("overview-top-3")).toHaveTextContent(/0,95tr$/);
    expect(screen.getByTestId("overview-top-0").parent).toBe(screen.getByTestId("overview-top-1").parent);
    expect(screen.getByTestId("overview-top-0").parent).not.toBe(screen.getByTestId("overview-top-2").parent);
    expect(flat(screen.getByTestId("overview-top-0"))).toMatchObject({ gap: 8 });
    expect(flat(screen.getByTestId("overview-recent"))).toMatchObject({ paddingVertical: 8, paddingHorizontal: 16 });
    const row = flat(screen.getAllByTestId(/^recent-expense-/)[0]);
    expect(row).toMatchObject({ minHeight: 62, borderTopWidth: 1, borderTopColor: lightColors.divider });
  });
});

describe("#548 sections under the calendar", () => {
  const prefs = () => createPreferencesRepository(global.__OVERVIEW_TEST_DB__ as unknown as AnyDb);
  afterEach(() => useThemeStore.setState({ preference: "auto", hydrated: false }));

  it("AC1: 1.300.000đ after 1.000.000đ shows the alert with 30%", async () => {
    await add(1_000_000, "2026-10-05T03:00:00Z");
    await add(1_300_000, "2026-11-05T03:00:00Z");
    await renderOverview();
    expect(await screen.findByTestId("overview-banner")).toHaveTextContent(
      "Chi tiêu tháng này đang cao hơn tháng trước 30%. Mức cảnh báo là 20%.",
    );
  });

  it("AC1: exactly +20% shows no alert", async () => {
    await add(1_000_000, "2026-10-05T03:00:00Z");
    await add(1_200_000, "2026-11-05T03:00:00Z");
    await renderOverview();
    await screen.findByTestId("overview-top-0");
    expect(screen.queryByTestId("overview-banner")).toBeNull();
  });

  it("AC1: +30% with the switch off shows no alert", async () => {
    await prefs().setAlertOverLastMonth(false);
    await add(1_000_000, "2026-10-05T03:00:00Z");
    await add(1_300_000, "2026-11-05T03:00:00Z");
    await renderOverview();
    await screen.findByTestId("overview-top-0");
    expect(screen.queryByTestId("overview-banner")).toBeNull();
  });

  it("the alert is about the current month, so it hides while another month is shown", async () => {
    await add(1_000_000, "2026-09-05T03:00:00Z");
    await add(2_000_000, "2026-10-05T03:00:00Z");
    await add(3_000_000, "2026-11-05T03:00:00Z");
    await renderOverview();
    await screen.findByTestId("overview-banner");
    await fireEvent.press(screen.getByTestId("home-prev-month"));
    await waitFor(() => expect(text("overview-expense")).toBe("2.000.000đ"));
    expect(screen.queryByTestId("overview-banner")).toBeNull();
  });

  it("AC2: Top danh mục uses my share, and tapping the list opens Thống kê", async () => {
    // Full amounts are 2.400.000đ and 800.000đ; my shares are a quarter of them.
    await add(600_000, "2026-11-02T03:00:00Z", "Lưu trú");
    await add(200_000, "2026-11-03T03:00:00Z", "Ăn uống");
    await renderOverview();
    expect(await screen.findByTestId("overview-top-0")).toHaveTextContent("Lưu trú0,6tr");
    expect(screen.getByTestId("overview-top-1")).toHaveTextContent("Ăn uống0,2tr");
    await fireEvent.press(screen.getByTestId("overview-top-open"));
    await screen.findByTestId("screen-stats");
    await waitFor(() => expect(text("stats-total")).toBe("800.000đ"));
  });

  it("AC3: each recent row shows the group, the payer, the full amount and phần bạn; only live group expenses", async () => {
    const db = global.__OVERVIEW_TEST_DB__ as unknown as AnyDb;
    await seedHiddenRows(db);
    const e = await add(85_000, "2026-11-05T03:00:00Z");
    const g = await theGroup();
    const mine = await createGroupExpenseRepository(db).createGroupExpense({
      groupId: g.id,
      amount: 200_000,
      payerMemberId: g.ids[0],
      splitMode: "equal",
      shares: g.ids.map((memberId) => ({ memberId })),
      occurredAt: "2026-11-06T03:00:00Z",
      categoryId: catId("Lưu trú"),
      note: "Khách sạn",
    });
    const groups = createGroupRepository(db);
    const old = await groups.createGroup({ name: "Nhóm cũ", members: ["Nam"] });
    await createGroupExpenseRepository(db).createGroupExpense({
      groupId: old.id,
      amount: 10_000,
      payerMemberId: old.members[0].id,
      splitMode: "equal",
      shares: old.members.map((m) => ({ memberId: m.id })),
      occurredAt: "2026-11-07T03:00:00Z",
    });
    await groups.deleteGroup(old.id);

    await renderOverview();
    await screen.findByTestId(`overview-open-${e.id}`);
    expect(screen.getAllByTestId(/^overview-open-/).map((n) => n.props.testID)).toEqual([
      `overview-open-${mine.id}`,
      `overview-open-${e.id}`,
    ]);
    const row = within(screen.getByTestId(`recent-expense-${e.id}`));
    expect(row.getByText("Ăn uống")).toBeTruthy(); // no note: named after its category
    expect(row.getByText("ĂU")).toBeTruthy();
    expect(row.getByText("Đà Lạt · An trả")).toBeTruthy();
    expect(row.getByText("340.000đ")).toBeTruthy();
    expect(row.getByText("phần bạn 85.000đ")).toBeTruthy();
    const own = within(screen.getByTestId(`recent-expense-${mine.id}`));
    expect(own.getByText("Khách sạn")).toBeTruthy();
    expect(own.getByText("Đà Lạt · Tôi trả")).toBeTruthy();
    expect(own.getByText("phần bạn 50.000đ")).toBeTruthy();
  });

  it.each(["light", "dark"] as const)("uses the design tokens in the %s theme", async (scheme) => {
    useThemeStore.setState({ preference: scheme, hydrated: true });
    const { colors: c, pastels } = tokensFor(scheme);
    await add(1_000_000, "2026-10-05T03:00:00Z");
    const e = await add(1_300_000, "2026-11-05T03:00:00Z");
    await renderOverview();
    await screen.findByTestId("overview-banner");
    const flat = (id: string) => StyleSheet.flatten(screen.getByTestId(id).props.style);
    expect(flat("overview-banner").backgroundColor).toBe(c.warningBg);
    expect(flat("overview-top").backgroundColor).toBe(c.surface);
    expect(flat("overview-recent").backgroundColor).toBe(c.surface);
    expect(flat(`recent-expense-${e.id}`).borderTopColor).toBe(c.divider);
    expect(flat(`recent-tile-${e.id}`).backgroundColor).toBe(pastels.green.bg);
    expect(flat(`recent-share-${e.id}`).color).toBe(c.textMuted);
  });
});

describe("Tổng quan month picker sheet", () => {
  it("AC2: picking a month closes the sheet and reloads that month", async () => {
    await add(50_000, "2026-11-05T03:00:00Z");
    await add(70_000, "2026-10-05T03:00:00Z");
    await renderOverview();
    await waitFor(() => expect(text("overview-expense")).toBe("50.000đ"));
    await fireEvent.press(screen.getByTestId("home-month-title"));
    expect(await screen.findByTestId("month-picker-layer")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("month-picker-2026-10"));
    await waitFor(() => expect(text("overview-expense")).toBe("70.000đ"));
    await waitFor(() => expect(screen.queryByTestId("month-picker-layer")).toBeNull());
    expect(screen.getByText("Tháng 10/2026")).toBeTruthy();
  });

  it("AC2: a backdrop press closes the sheet without reloading", async () => {
    await add(50_000, "2026-11-05T03:00:00Z");
    await renderOverview();
    await waitFor(() => expect(text("overview-expense")).toBe("50.000đ"));
    await fireEvent.press(screen.getByTestId("home-month-title"));
    await screen.findByTestId("month-picker-layer");
    await fireEvent.press(within(screen.getByTestId("month-picker-backdrop")).getByLabelText("Đóng"));
    await waitFor(() => expect(screen.queryByTestId("month-picker-layer")).toBeNull());
    expect(text("overview-expense")).toBe("50.000đ");
    expect(screen.getByText("Tháng 11/2026")).toBeTruthy();
  });

  it("AC2: Modal onRequestClose closes the sheet", async () => {
    await add(50_000, "2026-11-05T03:00:00Z");
    await renderOverview();
    await waitFor(() => expect(text("overview-expense")).toBe("50.000đ"));
    await fireEvent.press(screen.getByTestId("home-month-title"));
    await screen.findByTestId("month-picker-layer");
    let modal = screen.getByTestId("month-picker-layer").parent;
    while (modal && !("onRequestClose" in modal.props)) modal = modal.parent;
    await act(async () => modal!.props.onRequestClose());
    await waitFor(() => expect(screen.queryByTestId("month-picker-layer")).toBeNull());
    expect(screen.getByText("Tháng 11/2026")).toBeTruthy();
  });
});
