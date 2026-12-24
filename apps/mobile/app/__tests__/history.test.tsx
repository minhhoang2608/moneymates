import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { setStatusBarStyle } from "expo-status-bar";
import { StyleSheet } from "react-native";
import { fireEvent, renderRouter, screen, waitFor } from "expo-router/testing-library";

import {
  createGroupExpenseRepository,
  createGroupRepository,
  createSettlementRepository,
  createTransactionRepository,
} from "@/db/repositories";
import { lightColors } from "@/theme/tokens";
import type { AnyDb } from "@/db/seed";
import { openTestDb } from "@/db/testing/testDb";
import { catId, countLiveRows, seedHiddenRows } from "@/testing/repoTestUtils";

jest.mock("expo-status-bar", () => ({
  ...jest.requireActual("expo-status-bar"),
  setStatusBarStyle: jest.fn(),
}));
jest.mock("@expo-google-fonts/inter", () => ({ useFonts: () => [true, null] }));
jest.mock("@/db/DatabaseProvider", () => ({
  DatabaseProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@/db/client", () => {
  const db = new Proxy({}, { get: (_t, key) => (global.__HISTORY_TEST_DB__ as never)[key] });
  return { db };
});

declare global {
  var __HISTORY_TEST_DB__: object;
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
  file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "mm-history-")), "test.db");
  global.__HISTORY_TEST_DB__ = openTestDb(file).db;
});
afterEach(() => jest.useRealTimers());

const repo = () => createTransactionRepository(global.__HISTORY_TEST_DB__ as unknown as AnyDb);
const reopened = () => createTransactionRepository(openTestDb(file).db as unknown as AnyDb);

let groupMemo: { id: string; ids: string[] } | null = null;
beforeEach(() => {
  groupMemo = null;
});

/** Expenses are group expenses (split equally with one other member); income stays a hidden personal row. */
async function add(
  amount: number,
  occurred_at: string,
  extra: { note?: string; type?: "expense" | "income"; cat?: string } = {},
) {
  const type = extra.type ?? "expense";
  const db = global.__HISTORY_TEST_DB__ as unknown as AnyDb;
  if (type === "income") {
    return repo().create({
      type,
      amount,
      occurred_at,
      note: extra.note ?? "",
      category_id: catId(extra.cat ?? "Lương", type),
    });
  }
  if (!groupMemo) {
    const g = await createGroupRepository(db).createGroup({ name: "Nhóm", members: ["An"] });
    groupMemo = { id: g.id, ids: g.members.map((m) => m.id) };
  }
  return createGroupExpenseRepository(db).createGroupExpense({
    groupId: groupMemo.id,
    amount,
    payerMemberId: groupMemo.ids[0],
    splitMode: "equal",
    shares: groupMemo.ids.map((memberId) => ({ memberId })),
    occurredAt: occurred_at,
    note: extra.note ?? "",
    categoryId: catId(extra.cat ?? "Ăn uống", "expense"),
  });
}

async function deleteRow(id: string) {
  await fireEvent.press(screen.getByTestId(`history-delete-${id}`));
  await fireEvent.press(await screen.findByTestId("expense-delete-popup-confirm"));
}

async function renderHistory() {
  await renderRouter("./app", { initialUrl: "/history" });
  await screen.findByTestId("screen-history");
}

describe("Lịch sử screen", () => {
  it("AC1: renders 3 day headers newest first with signed amounts", async () => {
    await add(55_000, "2026-11-22T03:00:00Z", { note: "cà phê" });
    await add(25_000_000, "2026-11-21T03:00:00Z", { type: "income", note: "lương" });
    await add(30_000, "2026-11-20T03:00:00Z", { note: "xăng", cat: "Di chuyển" });
    await renderHistory();
    await screen.findByText("55.000đ");
    // Personal income is hidden in v1.1, so its day has no header either.
    expect(screen.queryByText("+25.000.000đ")).toBeNull();
    const headers = screen.getAllByTestId(/^history-day-/).map((n) => n.props.testID);
    expect(headers).toEqual(["history-day-2026-11-22", "history-day-2026-11-20"]);
    expect(screen.getByText("Hôm nay, 22/11")).toBeTruthy();
  });

  it("AC2: Tháng 11 + Ăn uống shows only the match; clearing returns to the current month", async () => {
    await add(40_000, "2026-11-10T03:00:00Z", { note: "match" });
    await add(70_000, "2026-11-11T03:00:00Z", { note: "other cat", cat: "Di chuyển" });
    await add(5_000_000, "2026-11-12T03:00:00Z", { note: "income", type: "income" });
    await add(90_000, "2026-10-12T03:00:00Z", { note: "october" });
    await renderHistory();
    await screen.findByText("match");
    // default month = November: the October row is hidden already
    expect(screen.queryByText("october")).toBeNull();
    expect(screen.queryByTestId("history-clear-filters")).toBeNull();
    await fireEvent.press(screen.getByTestId("history-chip-category"));
    await fireEvent.press(await screen.findByTestId(`history-pick-category-${catId("Ăn uống")}`));
    await waitFor(() => expect(screen.queryByText("other cat")).toBeNull());
    expect(screen.getByText("match")).toBeTruthy();
    expect(screen.queryByText("income")).toBeNull();
    await fireEvent.press(screen.getByTestId("history-clear-filters"));
    await screen.findByText("other cat");
    expect(screen.queryByText("october")).toBeNull();
    expect(screen.queryByText("income")).toBeNull();
    expect(screen.queryByTestId("history-clear-filters")).toBeNull();
  });

  it("#711 AC2: a search shows the clear button, which wraps instead of being cut off", async () => {
    await add(40_000, "2026-11-10T03:00:00Z", { note: "match" });
    await renderHistory();
    await screen.findByText("match");
    expect(screen.queryByTestId("history-clear-filters")).toBeNull();
    expect(StyleSheet.flatten(screen.getByTestId("history-chips").props.style).flexWrap).toBe("wrap");
    await fireEvent.changeText(screen.getByTestId("history-search"), "zzz");
    await screen.findByTestId("history-clear-filters");
  });

  it("#711 AC1: rows of a day form one rounded card with dividers, plain amounts and a hint", async () => {
    await add(40_000, "2026-11-22T03:00:00Z", { note: "một" });
    await add(50_000, "2026-11-22T02:00:00Z", { note: "hai" });
    await add(60_000, "2026-11-20T03:00:00Z", { note: "ba" });
    await renderHistory();
    await screen.findByText("một");
    const cards = screen.getAllByTestId(/^history-row-anim-/).map((n) => StyleSheet.flatten(n.props.style));
    expect(cards).toHaveLength(3);
    expect(cards[0]).toMatchObject({ backgroundColor: lightColors.surface, borderTopLeftRadius: 16 });
    expect(cards[0].borderBottomLeftRadius).toBeUndefined();
    expect(cards[1]).toMatchObject({ borderBottomLeftRadius: 16 });
    expect(cards[1].borderTopLeftRadius).toBeUndefined();
    expect(cards[2]).toMatchObject({ borderTopLeftRadius: 16, borderBottomLeftRadius: 16 });
    const rows = screen.getAllByTestId(/^history-row-[0-9a-f-]{36}$/).map((n) => StyleSheet.flatten(n.props.style));
    expect(rows[0].borderTopWidth).toBeUndefined();
    expect(rows[1]).toMatchObject({ borderTopWidth: 1 });
    expect(rows[2].borderTopWidth).toBeUndefined();
    const amount = screen.getByText("40.000đ");
    expect(StyleSheet.flatten(amount.props.style).color).toBe(lightColors.text);
    expect(screen.getByTestId("history-hint")).toHaveTextContent(
      "Chạm để xem chi tiết. Vuốt sang trái để sửa hoặc xoá.",
    );
    expect(screen.getByTestId("history-search-icon")).toBeTruthy();
  });

  it("#711 AC1: no hint on the empty state", async () => {
    await renderHistory();
    await screen.findByTestId("history-empty");
    expect(screen.queryByTestId("history-hint")).toBeNull();
  });

  it("AC1: no Nguồn tiền or Chi / Thu chip, no Thu in the day header, income category not listed", async () => {
    await add(55_000, "2026-11-22T03:00:00Z", { note: "cà phê" });
    await add(25_000_000, "2026-11-22T04:00:00Z", { type: "income", note: "lương" });
    await renderHistory();
    await screen.findByText("55.000đ");
    expect(screen.queryByTestId("history-chip-source")).toBeNull();
    expect(screen.queryByTestId("history-chip-type")).toBeNull();
    expect(screen.queryByText(/Nguồn tiền/)).toBeNull();
    expect(screen.queryByText(/Chi \/ Thu/)).toBeNull();
    expect(screen.queryByText(/Thu /)).toBeNull();
    await fireEvent.press(screen.getByTestId("history-chip-category"));
    await screen.findByTestId(`history-pick-category-${catId("Ăn uống")}`);
    expect(screen.queryByTestId(`history-pick-category-${catId("Lương", "income")}`)).toBeNull();
  });

  it("AC4: hidden personal, income and money-source rows do not crash the screen and are not deleted", async () => {
    const db = global.__HISTORY_TEST_DB__ as unknown as AnyDb;
    await seedHiddenRows(db);
    const before = await countLiveRows(db);
    await renderHistory();
    await screen.findByTestId("history-empty");
    expect(await countLiveRows(db)).toEqual(before);
  });

  it("AC3: search 'phở' (any case) keeps only phở bò", async () => {
    await add(55_000, "2026-11-22T03:00:00Z", { note: "phở bò" });
    await add(20_000, "2026-11-22T02:00:00Z", { note: "cà phê" });
    await renderHistory();
    await screen.findByText("cà phê");
    await fireEvent.changeText(screen.getByTestId("history-search"), "PHỞ");
    await waitFor(() => expect(screen.queryByText("cà phê")).toBeNull());
    expect(screen.getByText("phở bò")).toBeTruthy();
  });

  it("#545 AC1: group chip + search narrow the list; the day header shows my share", async () => {
    await add(200_000, "2026-11-22T03:00:00Z", { note: "lẩu nấm" });
    await add(60_000, "2026-11-22T02:00:00Z", { note: "cà phê" });
    await renderHistory();
    await screen.findByText("cà phê");
    expect(screen.getByText("Phần bạn 130.000đ")).toBeTruthy();
    expect(screen.getByText("phần bạn 100.000đ")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("history-chip-group"));
    await fireEvent.press(await screen.findByTestId(`history-pick-group-${groupMemo!.id}`));
    await fireEvent.changeText(screen.getByTestId("history-search"), "LẨU");
    await waitFor(() => expect(screen.queryByText("cà phê")).toBeNull());
    expect(screen.getByText("lẩu nấm")).toBeTruthy();
    expect(screen.getByText("Nhóm ▾")).toBeTruthy();
  });

  it("#545 AC2: ?date= opens a day chip and shows only that day; the chip clears back to the month", async () => {
    await add(10_000, "2026-11-05T03:00:00Z", { note: "ngày năm" });
    await add(20_000, "2026-11-06T03:00:00Z", { note: "ngày sáu" });
    await renderRouter("./app", { initialUrl: "/history?date=2026-11-05" });
    await screen.findByText("ngày năm");
    expect(screen.queryByText("ngày sáu")).toBeNull();
    await fireEvent.press(screen.getByTestId("history-chip-day"));
    await screen.findByText("ngày sáu");
    expect(screen.queryByTestId("history-chip-day")).toBeNull();
  });

  it("#545 AC2: a bad ?date= is ignored", async () => {
    await add(10_000, "2026-11-05T03:00:00Z", { note: "ngày năm" });
    await renderRouter("./app", { initialUrl: "/history?date=nope" });
    await screen.findByText("ngày năm");
    expect(screen.queryByTestId("history-chip-day")).toBeNull();
  });

  it("AC4: delete shows undo, undo restores the same row", async () => {
    const t = await add(55_000, "2026-11-22T03:00:00Z", { note: "phở bò" });
    await renderHistory();
    await screen.findByText("phở bò");
    await deleteRow(t.id);
    await waitFor(() => expect(screen.queryByText("phở bò")).toBeNull());
    await fireEvent.press(await screen.findByTestId("app-toast-action"));
    await screen.findByText("phở bò");
    expect(screen.getByText("55.000đ")).toBeTruthy();
    const [back] = await repo().list();
    expect(back).toMatchObject({ id: t.id, amount: 55_000, note: "phở bò", category_id: t.category_id });
    expect(back.deleted_at).toBeNull();
  });

  it("AC1: rows are animated wrappers; deleting one removes only that row", async () => {
    const a = await add(55_000, "2026-11-22T03:00:00Z", { note: "phở bò" });
    const b = await add(30_000, "2026-11-22T04:00:00Z", { note: "cà phê" });
    await renderHistory();
    const wrapper = await screen.findByTestId(`history-row-anim-${a.id}`);
    expect(wrapper.props.entering).toBeDefined();
    expect(wrapper.props.exiting).toBeDefined();
    expect(wrapper.props.layout).toBeDefined();
    await deleteRow(a.id);
    await waitFor(() => expect(screen.queryByTestId(`history-row-anim-${a.id}`)).toBeNull());
    expect(screen.getByTestId(`history-row-anim-${b.id}`)).toBeTruthy();
  });

  it("AC4: without undo the row stays deleted after reopening the db", async () => {
    const t = await add(55_000, "2026-11-22T03:00:00Z", { note: "phở bò" });
    await renderHistory();
    await screen.findByText("phở bò");
    await deleteRow(t.id);
    await waitFor(() => expect(screen.queryByText("phở bò")).toBeNull());
    expect(await reopened().list()).toEqual([]);
  });

  it("#549 AC1: Sửa opens the edit form for that expense", async () => {
    const t = await add(120_000, "2026-11-22T03:00:00Z", { note: "Cà phê" });
    await renderHistory();
    await screen.findByText("Cà phê");
    await fireEvent.press(screen.getByTestId(`history-edit-${t.id}`));
    expect(screen).toHavePathname("/transaction/new");
    expect(screen).toHaveSearchParams({ transactionId: t.id });
  });

  it("#549 AC2: the popup shows name, amount and the recalc sentence; Huỷ keeps the row", async () => {
    const t = await add(120_000, "2026-11-22T03:00:00Z", { note: "Cà phê" });
    await renderHistory();
    await screen.findByText("Cà phê");
    await fireEvent.press(screen.getByTestId(`history-delete-${t.id}`));
    expect(await screen.findByText("Xoá khoản chi này?")).toBeTruthy();
    expect(screen.getByTestId("expense-delete-popup-amount").props.children).toBe("120.000đ");
    expect(screen.getAllByText("Nhóm · Tôi trả").length).toBeGreaterThan(0); // #663 (row and popup)
    expect(screen.queryByText(/−/)).toBeNull();
    expect(screen.getByText("Số tiền mỗi người trong nhóm cần trả sẽ được tính lại.")).toBeTruthy();
    expect(screen.queryByTestId("expense-delete-popup-warning")).toBeNull();
    await fireEvent.press(screen.getByTestId("expense-delete-popup-cancel"));
    await waitFor(() => expect(screen.queryByText("Xoá khoản chi này?")).toBeNull());
    expect(screen.getByText("Cà phê")).toBeTruthy();
    expect((await repo().getById(t.id))?.deleted_at ?? null).toBeNull();
  });

  it("#549 AC2: Xoá sets deleted_at and shows the Hoàn tác toast", async () => {
    const t = await add(120_000, "2026-11-22T03:00:00Z", { note: "Cà phê" });
    await renderHistory();
    await screen.findByText("Cà phê");
    await deleteRow(t.id);
    await waitFor(() => expect(screen.queryByText("Cà phê")).toBeNull());
    expect(await screen.findByText("Đã xoá khoản chi")).toBeTruthy();
    expect(await repo().getById(t.id)).toBeNull();
  });

  it("#549 AC3: the popup warns when a paid balance flips; the payment survives the delete", async () => {
    const db = global.__HISTORY_TEST_DB__ as unknown as AnyDb;
    const g = await createGroupRepository(db).createGroup({ name: "Đà Lạt", members: ["An", "Bình", "Chi"] });
    const [me, an, ...rest] = g.members.map((m) => m.id);
    const ge = createGroupExpenseRepository(db);
    const all = [me, an, ...rest].map((memberId) => ({ memberId }));
    const hotel = await ge.createGroupExpense({
      groupId: g.id,
      amount: 2_400_000,
      payerMemberId: me,
      splitMode: "equal",
      shares: all,
      occurredAt: "2026-11-22T03:00:00Z",
      note: "Khách sạn",
      categoryId: catId("Ăn uống", "expense"),
    });
    await ge.createGroupExpense({
      groupId: g.id,
      amount: 600_000,
      payerMemberId: an,
      splitMode: "equal",
      shares: all,
      occurredAt: "2026-11-22T04:00:00Z",
      note: "Ăn tối",
      categoryId: catId("Ăn uống", "expense"),
    });
    const settle = createSettlementRepository(db);
    await settle.markPaid(g.id, an, 150_000);
    await renderHistory();
    await screen.findByText("Khách sạn");
    await fireEvent.press(screen.getByTestId(`history-delete-${hotel.id}`));
    expect(
      await screen.findByText("An đã trả bạn 150.000đ. Sau khi xoá, bạn sẽ cần trả lại An 600.000đ."),
    ).toBeTruthy();
    await fireEvent.press(screen.getByTestId("expense-delete-popup-confirm"));
    await waitFor(() => expect(screen.queryByText("Khách sạn")).toBeNull());
    const state = await settle.getGroupState(g.id);
    expect(state.payments.filter((p) => p.paidAt)).toHaveLength(1);
  });

  it("#549 AC4: the row disappears right after confirm, before the reload", async () => {
    const t = await add(120_000, "2026-11-22T03:00:00Z", { note: "Cà phê" });
    await renderHistory();
    await screen.findByText("Cà phê");
    await fireEvent.press(screen.getByTestId(`history-delete-${t.id}`));
    await fireEvent.press(await screen.findByTestId("expense-delete-popup-confirm"));
    await waitFor(() => expect(screen.queryByText("Cà phê")).toBeNull());
  });

  it("AC5: empty db and no-match filters show empty states", async () => {
    await renderHistory();
    expect(await screen.findByText("Chưa có khoản chi nào")).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId("history-search"), "zzz");
    expect(await screen.findByText("Không có khoản chi phù hợp")).toBeTruthy();
  });

  it("AC5: a group row shows the group name and the full amount; personal rows are hidden", async () => {
    const db = global.__HISTORY_TEST_DB__ as unknown as AnyDb;
    const g = await createGroupRepository(db).createGroup({ name: "Đà Lạt", members: ["An"] });
    const [me, an] = g.members.map((m) => m.id);
    const t = await createGroupExpenseRepository(db).createGroupExpense({
      groupId: g.id,
      amount: 1_000_000,
      payerMemberId: me,
      splitMode: "equal",
      shares: [{ memberId: me }, { memberId: an }],
      occurredAt: "2026-11-22T03:00:00Z",
      note: "khách sạn",
    });
    const p = await repo().create({
      type: "expense",
      amount: 30_000,
      occurred_at: "2026-11-22T04:00:00Z",
      note: "xăng",
      category_id: catId("Ăn uống", "expense"),
    });
    await renderHistory();
    expect((await screen.findByTestId(`history-group-label-${t.id}`)).props.children).toBe("Đà Lạt · Tôi trả");
    expect(screen.queryByText(/Hoá đơn · Nhóm|Nhóm Đà Lạt/)).toBeNull();
    await fireEvent.changeText(screen.getByTestId("history-search"), "khách");
    await waitFor(() =>
      expect(screen.getByTestId(`history-group-label-${t.id}`).props.children).toBe("Đà Lạt · Tôi trả"),
    );
    expect(screen.getByText("1.000.000đ")).toBeTruthy();
    expect(screen.queryByText("xăng")).toBeNull();
    expect(screen.queryByTestId(`history-delete-${p.id}`)).toBeNull();
  });

  it("AC1/AC3: spacing matches the design (no extra gaps)", async () => {
    await add(55_000, "2026-11-22T03:00:00Z", { note: "cà phê" });
    await add(30_000, "2026-11-21T03:00:00Z", { note: "xăng" });
    await renderHistory();
    await screen.findByText("55.000đ");
    const flat = (id: string, prop = "style") => StyleSheet.flatten(screen.getByTestId(id).props[prop]);
    expect(flat("history-search-box").marginTop).toBe(12);
    expect(flat("history-chips").marginTop).toBe(12);
    expect(flat("history-list").flex).toBe(1);
    expect(flat("history-list", "contentContainerStyle").paddingTop).toBe(12);
    expect(flat("history-day-2026-11-22")?.marginTop).toBeUndefined();
    expect(flat("history-day-2026-11-21").marginTop).toBe(14);
  });

  it("AC2/AC3: status bar content is dark", async () => {
    await renderHistory();
    expect(setStatusBarStyle).toHaveBeenLastCalledWith("dark");
  });

  it.each([
    ["/", "dark"],
    ["/scan", "light"],
  ])("status bar content on %s is %s", async (initialUrl, style) => {
    await renderRouter("./app", { initialUrl });
    await waitFor(() => expect(setStatusBarStyle).toHaveBeenLastCalledWith(style));
  });
});

describe("Lịch sử picker sheets", () => {
  it("AC3: the month filter opens as a docked sheet and picking applies it", async () => {
    await add(40_000, "2026-11-10T03:00:00Z", { note: "november" });
    await add(90_000, "2026-10-12T03:00:00Z", { note: "october" });
    await renderHistory();
    await screen.findByText("november");
    await fireEvent.press(screen.getByTestId("history-chip-month"));
    const layer = await screen.findByTestId("sheet-picker-layer");
    expect(layer).toBeTruthy();
    expect(screen.getByTestId("sheet-picker-panel")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("history-pick-month-2026-10"));
    await screen.findByText("october");
    expect(screen.queryByText("november")).toBeNull();
    await waitFor(() => expect(screen.queryByTestId("sheet-picker-layer")).toBeNull());
  });
});

describe("Lịch sử paging", () => {
  /** 2 expenses a day on 1..20/11 (40 rows, more than one page of 30), newest day first. */
  async function seedPages() {
    for (let d = 1; d <= 20; d++) {
      const day = String(d).padStart(2, "0");
      await add(10_000, `2026-11-${day}T03:00:00Z`, { note: `a-${day}` });
      await add(20_000, `2026-11-${day}T04:00:00Z`, { note: `b-${day}` });
    }
  }
  // FlatList only mounts a window of rows, so read the loaded rows from its data.
  type ListItem = { kind: "header" | "row"; txn?: { note: string }; group?: { dayKey: string } };
  const listData = () => screen.getByTestId("history-list").props.data as ListItem[];
  const rowNotes = () => listData().flatMap((i) => (i.kind === "row" ? [i.txn!.note] : []));
  const dayKeys = () => listData().flatMap((i) => (i.kind === "header" ? [i.group!.dayKey] : []));
  const slow = { timeout: 8000 };

  it("shows the skeleton before the first load finishes", async () => {
    await add(55_000, "2026-11-22T03:00:00Z", { note: "cà phê" });
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    const real = jest.requireActual("@/db/repositories/transactionRepository");
    const original = real.createTransactionRepository;
    const spy = jest.spyOn(real, "createTransactionRepository").mockImplementation(((db: AnyDb) => {
      const r = original(db);
      return new Proxy(r, {
        get: (t, k) =>
          k === "listHistoryPage"
            ? async (...args: unknown[]) => {
                await gate;
                return t.listHistoryPage(...args);
              }
            : t[k],
      });
    }) as never);
    try {
      await renderHistory();
      expect(screen.getByTestId("history-skeleton")).toBeTruthy();
      expect(screen.queryByTestId("history-list")).toBeNull();
      release();
      await screen.findByText("cà phê");
      expect(screen.queryByTestId("history-skeleton")).toBeNull();
    } finally {
      spy.mockRestore();
    }
  });

  it("page 1 stops at whole days; onEndReached appends page 2 without duplicates", async () => {
    await seedPages();
    await renderHistory();
    await screen.findByText("b-20", {}, slow);
    const first = rowNotes();
    expect(first.length).toBeGreaterThan(0);
    expect(first.length).toBeLessThan(40);
    expect(first.length % 2).toBe(0); // whole days only
    expect(first).not.toContain("a-01");

    await fireEvent(screen.getByTestId("history-list"), "endReached");
    await waitFor(() => expect(rowNotes()).toContain("a-01"), slow);
    const all = rowNotes();
    expect(all).toHaveLength(40);
    expect(new Set(all).size).toBe(40);
    expect(dayKeys()).toHaveLength(20);
    expect(new Set(dayKeys()).size).toBe(20);
    // the first page's rows are unchanged and in front
    expect(all.slice(0, first.length)).toEqual(first);
    // day headers (my share = half of 30.000đ) are intact
    expect(screen.getAllByText("Phần bạn 15.000đ").length).toBeGreaterThan(0);
  });

  it("changing the search resets the list to page 1", async () => {
    await seedPages();
    await renderHistory();
    await screen.findByText("b-20", {}, slow);
    await fireEvent(screen.getByTestId("history-list"), "endReached");
    await waitFor(() => expect(rowNotes()).toContain("a-01"), slow);
    await fireEvent.changeText(screen.getByTestId("history-search"), "b-2");
    await waitFor(() => expect(rowNotes()).toEqual(["b-20"]), slow);
  });

  it("changing a filter resets the list to page 1", async () => {
    await seedPages();
    await renderHistory();
    await screen.findByText("b-20", {}, slow);
    await fireEvent(screen.getByTestId("history-list"), "endReached");
    await waitFor(() => expect(rowNotes()).toContain("a-01"), slow);
    await fireEvent.press(screen.getByTestId("history-chip-group"));
    await fireEvent.press(await screen.findByTestId(`history-pick-group-${groupMemo!.id}`));
    await waitFor(() => expect(rowNotes()).not.toContain("a-01"), slow);
    expect(rowNotes()[0]).toBe("b-20");
    expect(rowNotes().length).toBeLessThan(40);
  });
});

describe("Lịch sử in a USD group (#874)", () => {
  it("AC1: the row amount and my share show USD", async () => {
    const db = global.__HISTORY_TEST_DB__ as unknown as AnyDb;
    const g = await createGroupRepository(db).createGroup({ name: "New York", currency: "USD", members: ["An"] });
    const ids = g.members.map((m) => m.id);
    const t = await createGroupExpenseRepository(db).createGroupExpense({
      groupId: g.id,
      amount: 1250,
      payerMemberId: ids[0],
      splitMode: "equal",
      shares: ids.map((memberId) => ({ memberId })),
      occurredAt: "2026-11-22T03:00:00Z",
      note: "Dinner",
      categoryId: catId("Ăn uống", "expense"),
    });
    await renderHistory();
    await screen.findByText("12,50 USD");
    expect(screen.getByTestId(`history-share-${t.id}`)).toHaveTextContent("phần bạn 6,25 USD");
  });
});
