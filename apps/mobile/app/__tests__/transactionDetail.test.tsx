import * as safeArea from "react-native-safe-area-context";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { fireEvent, renderRouter, screen, waitFor, within } from "expo-router/testing-library";

import {
  createGroupExpenseRepository,
  createCategoryRepository,
  createGroupRepository,
  createMoneySourceRepository,
  createTransactionRepository,
} from "@/db/repositories";
import type { AnyDb } from "@/db/seed";
import { openTestDb } from "@/db/testing/testDb";
import { darkColors, lightColors, tokensFor } from "@/theme/tokens";
import { categoryTileColors } from "@/lib/category/palette";
import { useThemeStore } from "@/stores/theme";
import { generateVietQr } from "@/lib/vietqr";
import { catId, countLiveRows, seedHiddenRows } from "@/testing/repoTestUtils";

jest.mock("@expo-google-fonts/inter", () => ({ useFonts: () => [true, null] }));
jest.mock("@/db/DatabaseProvider", () => ({
  DatabaseProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@/db/client", () => {
  const db = new Proxy({}, { get: (_t, key) => (global.__DETAIL_TEST_DB__ as never)[key] });
  return { db };
});

declare global {
  var __DETAIL_TEST_DB__: object;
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
  file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "mm-detail-")), "test.db");
  global.__DETAIL_TEST_DB__ = openTestDb(file).db;
});
afterEach(() => {
  jest.useRealTimers();
  useThemeStore.setState({ preference: "auto", hydrated: false });
});

const repo = () => createTransactionRepository(global.__DETAIL_TEST_DB__ as unknown as AnyDb);
const reopened = () => createTransactionRepository(openTestDb(file).db as unknown as AnyDb);

async function add(
  amount: number,
  occurred_at: string,
  extra: {
    note?: string;
    photo_uri?: string;
    qr_data?: string;
    source?: "manual" | "qr";
    cat?: string;
    money_source?: string;
  } = {},
) {
  // v1.1: only group expenses are listed, so every test row is a group expense (me + An, split equally).
  const db = global.__DETAIL_TEST_DB__ as unknown as AnyDb;
  const g = await createGroupRepository(db).createGroup({ name: "Nhóm", members: ["An"] });
  const ids = g.members.map((m) => m.id);
  const t = await createGroupExpenseRepository(db).createGroupExpense({
    groupId: g.id,
    amount,
    payerMemberId: ids[0],
    splitMode: "equal",
    shares: ids.map((memberId) => ({ memberId })),
    occurredAt: occurred_at,
    note: extra.note ?? "",
    categoryId: catId(extra.cat ?? "Ăn uống", "expense"),
  });
  return repo().update(t.id, {
    money_source: extra.money_source,
    photo_uri: extra.photo_uri,
    qr_data: extra.qr_data,
    source: extra.source,
  });
}

async function open(id: string, from = "/history") {
  await renderRouter("./app", { initialUrl: from });
  if (from === "/history") {
    await fireEvent.press(await screen.findByTestId(`history-open-${id}`));
  } else if (from === "/") {
    await fireEvent.press(await screen.findByTestId(`overview-open-${id}`));
  }
  await screen.findByTestId("screen-transaction-detail");
}

describe("Chi tiết khoản chi screen", () => {
  afterEach(() => jest.restoreAllMocks());

  it("keeps the header below the status bar", async () => {
    jest.spyOn(safeArea, "useSafeAreaInsets").mockReturnValue({ top: 30, bottom: 0, left: 0, right: 0 });
    const t = await add(50_000, "2026-11-21T07:02:00Z");
    await open(t.id);
    expect(screen.getByTestId("screen-header")).toHaveStyle({ paddingTop: 30, height: 94 });
  });

  it("AC1: shows no Nguồn tiền row", async () => {
    const t = await add(50_000, "2026-11-21T07:02:00Z", { money_source: "Visa" });
    await open(t.id);
    expect(screen.queryByTestId("detail-money-source")).toBeNull();
    expect(screen.queryByText(/Nguồn tiền/)).toBeNull();
    expect(screen.queryByText("Visa")).toBeNull();
  });

  it("AC4: a hidden income row opened by a stale link renders and nothing is deleted", async () => {
    const db = global.__DETAIL_TEST_DB__ as unknown as AnyDb;
    const seeded = await seedHiddenRows(db);
    const before = await countLiveRows(db);
    await renderRouter("./app", { initialUrl: `/transaction/${seeded.income.id}` });
    await screen.findByTestId("screen-transaction-detail");
    expect(await screen.findByText("25.000.000đ")).toBeTruthy();
    expect(screen.queryByText(/Nguồn tiền/)).toBeNull();
    expect(await countLiveRows(db)).toEqual(before);
  });

  it("AC1/AC4: History row opens the detail with all fields", async () => {
    const t = await add(50_000, "2026-11-21T07:02:00Z", {
      note: "phở bò",
      photo_uri: "file:///bill.jpg",
      money_source: "Ngân hàng",
    });
    await open(t.id);
    expect(await screen.findByText("50.000đ")).toBeTruthy();
    expect(screen.getByTestId("detail-category").props.children).toBe("Ăn uống");
    expect(screen.getByText("21/11/2026, 14:02")).toBeTruthy();
    expect(screen.queryByTestId("detail-note")).toBeNull();
    expect(screen.getByTestId("detail-title").props.children).toBe("phở bò");
    expect(screen.getByText("Chi tiết khoản chi")).toBeTruthy();
    expect(screen.getByText("Xoá khoản chi")).toBeTruthy();
    expect(screen.getByTestId("detail-tile")).toHaveStyle({ width: 56, height: 56, borderRadius: 16 });
    expect(screen.getByTestId("detail-amount")).toHaveStyle({ color: lightColors.text });
    expect(screen.getByTestId("detail-delete")).toHaveStyle({ borderColor: lightColors.dangerBorder });
    expect(screen.getByText("Xoá khoản chi")).toHaveStyle({ color: lightColors.danger });
    expect(screen.getByTestId("detail-source").props.children).toBe("Nhập tay");
    expect(screen.getByTestId("detail-photo")).toBeTruthy();
  });

  it("AC1: tile shows the category initials in the category colours", async () => {
    const t = await add(50_000, "2026-11-21T07:02:00Z", { note: "phở bò" });
    await open(t.id);
    const cat = (
      await createCategoryRepository(global.__DETAIL_TEST_DB__ as unknown as AnyDb).listByKind("expense")
    ).find((c) => c.name === "Ăn uống")!;
    const pair = categoryTileColors(cat.color, tokensFor("light"));
    const tile = screen.getByTestId("detail-tile");
    expect(tile).toHaveStyle({ backgroundColor: pair.bg });
    const label = cat.icon || "Ăn uống".slice(0, 2).toLocaleUpperCase("vi");
    expect(screen.getByText(label)).toHaveStyle({ color: pair.fg });
  });

  it("AC1: dark theme uses dark text for the amount and the dark delete border and label", async () => {
    useThemeStore.setState({ preference: "dark", hydrated: true });
    const t = await add(50_000, "2026-11-21T07:02:00Z", { note: "phở bò" });
    await open(t.id);
    expect(screen.getByTestId("detail-amount")).toHaveStyle({ color: darkColors.text });
    expect(screen.getByTestId("detail-delete")).toHaveStyle({ borderColor: darkColors.dangerBorder });
    expect(screen.getByText("Xoá khoản chi")).toHaveStyle({ color: darkColors.danger });
    const cat = (
      await createCategoryRepository(global.__DETAIL_TEST_DB__ as unknown as AnyDb).listByKind("expense")
    ).find((c) => c.name === "Ăn uống")!;
    expect(screen.getByTestId("detail-tile")).toHaveStyle({
      backgroundColor: categoryTileColors(cat.color, tokensFor("dark")).bg,
    });
  });

  it("AC4: Overview recent row opens the detail", async () => {
    const t = await add(30_000, "2026-11-21T07:02:00Z", { note: "xăng" });
    await open(t.id, "/");
    expect(await screen.findByText("30.000đ")).toBeTruthy();
  });

  it("shows the scanned QR card with payee and message", async () => {
    const qr_data = generateVietQr({
      bankBin: "970436",
      account: "0123456789",
      name: "KS DALAT",
      message: "DAT PHONG",
    });
    const t = await add(2_400_000, "2026-11-21T07:02:00Z", { qr_data, source: "qr" });
    await open(t.id);
    expect(await screen.findByTestId("detail-qr")).toBeTruthy();
    expect(screen.getByText("Nội dung: DAT PHONG")).toBeTruthy();
    expect(screen.getByTestId("detail-payee").props.children).toBe("KS DALAT · 0123456789");
    expect(screen.getByTestId("detail-source").props.children).toBe("Quét QR · Vietcombank");
    expect(screen.queryByTestId("detail-photo")).toBeNull();
  });

  it("shows not-found for an unknown id", async () => {
    await renderRouter("./app", { initialUrl: "/transaction/missing" });
    expect(await screen.findByTestId("detail-not-found")).toBeTruthy();
  });

  it("AC2: edit updates the detail and History", async () => {
    const t = await add(50_000, "2026-11-21T07:02:00Z", { note: "phở bò" });
    await open(t.id);
    await screen.findByText("50.000đ");
    await fireEvent.press(screen.getByTestId("detail-edit"));
    const input = await screen.findByTestId("amount-input");
    await fireEvent.changeText(input, "60000");
    await fireEvent.press(screen.getByTestId("save-button"));
    expect(await screen.findByText("60.000đ")).toBeTruthy();
    expect(screen.queryByText("50.000đ")).toBeNull();
    await fireEvent.press(screen.getByTestId("detail-back"));
    await screen.findByTestId("screen-history");
    expect(await screen.findByText("60.000đ")).toBeTruthy();
    expect(screen.queryByText("50.000đ")).toBeNull();
  });

  describe("AC3: delete", () => {
    it("has Sửa and Xoá buttons", async () => {
      const t = await add(50_000, "2026-11-21T07:02:00Z", { note: "phở bò" });
      await open(t.id);
      await screen.findByText("50.000đ");
      expect(screen.getByTestId("detail-edit")).toBeTruthy();
      expect(screen.getByTestId("detail-delete")).toBeTruthy();
    });

    it("confirm soft-deletes, returns to History and offers Hoàn tác", async () => {
      const t = await add(50_000, "2026-11-21T07:02:00Z", { note: "phở bò" });
      await open(t.id);
      await screen.findByText("50.000đ");
      await fireEvent.press(screen.getByTestId("detail-delete"));
      expect(await screen.findByText("Xoá khoản chi này?")).toBeTruthy();
      expect(screen.getByTestId("expense-delete-popup-amount").props.children).toBe("50.000đ");
      expect(screen.getByText(/ · Tôi trả$/)).toBeTruthy(); // #663
      expect(screen.queryByText(/−/)).toBeNull();
      await fireEvent.press(screen.getByTestId("expense-delete-popup-confirm"));
      await screen.findByTestId("screen-history");
      await waitFor(() => expect(screen.queryByText("phở bò")).toBeNull());
      expect(await repo().list()).toEqual([]);
      expect(await repo().getById(t.id)).toBeNull();
      await fireEvent.press(await screen.findByTestId("app-toast-action"));
      await screen.findByText("phở bò");
      expect((await repo().getById(t.id))?.deleted_at).toBeNull();
    });

    it("cancel leaves the transaction untouched", async () => {
      const t = await add(50_000, "2026-11-21T07:02:00Z", { note: "phở bò" });
      await open(t.id);
      await screen.findByText("50.000đ");
      await fireEvent.press(screen.getByTestId("detail-delete"));
      await fireEvent.press(await screen.findByTestId("expense-delete-popup-cancel"));
      expect(screen.getByTestId("screen-transaction-detail")).toBeTruthy();
      expect((await repo().getById(t.id))?.deleted_at).toBeNull();
    });
  });

  describe("group expense", () => {
    const db = () => global.__DETAIL_TEST_DB__ as unknown as AnyDb;
    async function groupExpense(amount = 1_000_000) {
      const groups = createGroupRepository(db());
      const exp = createGroupExpenseRepository(db());
      const g = await groups.createGroup({ name: "Đà Lạt", members: ["An", "Bình"] });
      const [me, an, binh] = g.members.map((m) => m.id);
      const t = await exp.createGroupExpense({
        groupId: g.id,
        amount,
        payerMemberId: an,
        splitMode: "equal",
        shares: [{ memberId: me }, { memberId: an }, { memberId: binh }],
        occurredAt: "2026-11-21T07:02:00Z",
        note: "khách sạn",
      });
      return { exp, t, me, an, binh };
    }

    it("AC1: shows group badge, payer and every share", async () => {
      const { t, me, an, binh } = await groupExpense();
      await open(t.id);
      expect((await screen.findByTestId("detail-group-badge")).props.children).toBe("Đà Lạt");
      expect(screen.getByTestId("detail-payer").props.children).toBe("An");
      expect(screen.getByTestId("detail-split-mode").props.children).toBe("Chia đều · 3 người");
      expect(screen.getByText("Chia tiền")).toBeTruthy();
      expect(screen.queryByText("Ghi chú")).toBeNull();
      const order = screen.getAllByTestId(/^detail-(title|amount|group-badge)$/).map((n) => n.props.testID);
      expect(order).toEqual(["detail-title", "detail-amount", "detail-group-badge"]);
      // Người chi sits in the facts card (with Danh mục), not in the Chia tiền card
      const facts = (id: string) => within(screen.getByTestId(id));
      const factsCard = screen.getByTestId("detail-payer").parent!.parent!;
      expect(within(factsCard).getByTestId("detail-category")).toBeTruthy();
      expect(within(factsCard).queryByTestId("detail-split")).toBeNull();
      expect(facts("detail-split").queryByTestId("detail-payer")).toBeNull();
      // one row per member in the Chia tiền card
      for (const id of [me, an, binh]) expect(facts("detail-split").getByTestId(`detail-share-${id}`)).toBeTruthy();
      expect(facts("detail-split").queryAllByTestId(/^detail-share-/)).toHaveLength(3);
      // 1.000.000 / 3: remainder goes to the first share (Tôi)
      expect(screen.getByTestId(`detail-share-${me}`).props.children).toBe("333.334đ");
      expect(screen.getByTestId(`detail-share-${an}`).props.children).toBe("333.333đ");
      expect(screen.getByTestId(`detail-share-${binh}`).props.children).toBe("333.333đ");
    });

    it("personal transactions are not listed in History", async () => {
      const t = await repo().create({
        type: "expense",
        amount: 50_000,
        occurred_at: "2026-11-21T07:02:00Z",
        note: "xăng",
        category_id: catId("Ăn uống", "expense"),
      });
      await renderRouter("./app", { initialUrl: "/history" });
      await screen.findByTestId("screen-history");
      expect(screen.queryByTestId(`history-open-${t.id}`)).toBeNull();
    });

    it("AC2: editing the amount recomputes the shares", async () => {
      const { t, exp, me, an } = await groupExpense();
      await open(t.id);
      await screen.findByTestId("detail-split");
      await fireEvent.press(screen.getByTestId("detail-edit"));
      await fireEvent.changeText(await screen.findByTestId("amount-input"), "900000");
      await fireEvent.press(screen.getByTestId("save-button"));
      expect(await screen.findByText("900.000đ")).toBeTruthy();
      await waitFor(() => expect(screen.getByTestId(`detail-share-${me}`).props.children).toBe("300.000đ"));
      expect(screen.getByTestId(`detail-share-${an}`).props.children).toBe("300.000đ");
      expect((await exp.getShares(t.id)).map((x) => x.amount)).toEqual([300_000, 300_000, 300_000]);
    });

    it("AC4: delete soft-deletes the transaction", async () => {
      const { t } = await groupExpense();
      await open(t.id);
      await screen.findByTestId("detail-split");
      await fireEvent.press(screen.getByTestId("detail-delete"));
      await fireEvent.press(await screen.findByTestId("expense-delete-popup-confirm"));
      await screen.findByTestId("screen-history");
      expect(await repo().getById(t.id)).toBeNull();
    });
  });
});

describe("Chi tiết khoản chi in a USD group (#874)", () => {
  it("AC1/AC3: the amount and every share show USD", async () => {
    const db = global.__DETAIL_TEST_DB__ as unknown as AnyDb;
    const g = await createGroupRepository(db).createGroup({ name: "New York", currency: "USD", members: ["An"] });
    const ids = g.members.map((m) => m.id);
    const t = await createGroupExpenseRepository(db).createGroupExpense({
      groupId: g.id,
      amount: 1250,
      payerMemberId: ids[0],
      splitMode: "equal",
      shares: ids.map((memberId) => ({ memberId })),
      occurredAt: "2026-11-21T07:02:00Z",
      note: "Dinner",
      categoryId: catId("Ăn uống", "expense"),
    });
    await open(t.id);
    expect(screen.getByTestId("detail-amount").props.children).toBe("12,50 USD");
    expect(screen.getByTestId(`detail-share-${ids[0]}`).props.children).toBe("6,25 USD");
  });
});

describe("Chi tiết khoản chi shows VND next to a foreign amount (#878)", () => {
  async function usdExpense(rate: number | null) {
    const db = global.__DETAIL_TEST_DB__ as unknown as AnyDb;
    const g = await createGroupRepository(db).createGroup({
      name: "New York",
      currency: "USD",
      members: ["An"],
      exchange_rate: rate,
    });
    const ids = g.members.map((m) => m.id);
    const t = await createGroupExpenseRepository(db).createGroupExpense({
      groupId: g.id,
      amount: 24000,
      payerMemberId: ids[0],
      splitMode: "equal",
      shares: ids.map((memberId) => ({ memberId })),
      occurredAt: "2026-11-21T07:02:00Z",
      note: "Dinner",
      categoryId: catId("Ăn uống", "expense"),
    });
    return { g, t, ids, db };
  }

  it("AC1/AC2: hero shows ≈ VND and the rate once; share rows show ≈ VND only", async () => {
    const { t, ids } = await usdExpense(260_000_000);
    await open(t.id);
    expect(screen.getByTestId("detail-amount-vnd").props.children).toBe("≈ 6.240.000đ · 1 USD = 26.000đ");
    expect(screen.getAllByText(/1 USD = 26\.000đ/)).toHaveLength(1);
    expect(screen.getByTestId(`detail-share-${ids[0]}-vnd`).props.children).toBe("≈ 3.120.000đ");
  });

  it("AC3: no rate means no ≈ line", async () => {
    const { t } = await usdExpense(null);
    await open(t.id);
    expect(screen.getByTestId("detail-amount").props.children).toBe("240,00 USD");
    expect(screen.queryByTestId("detail-amount-vnd")).toBeNull();
    expect(screen.queryByText(/≈/)).toBeNull();
  });

  it("AC4: a changed rate changes every VND line when the screen is opened again", async () => {
    const { t, g, db } = await usdExpense(260_000_000);
    await open(t.id);
    expect(screen.getByTestId("detail-amount-vnd").props.children).toContain("6.240.000đ");
    await createGroupRepository(db).updateGroup(g.id, { exchange_rate: 250_000_000 });
    await open(t.id);
    expect(screen.getByTestId("detail-amount-vnd").props.children).toBe("≈ 6.000.000đ · 1 USD = 25.000đ");
  });
});
