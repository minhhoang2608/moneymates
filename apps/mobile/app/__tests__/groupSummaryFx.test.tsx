import { useExpenseChanges } from "@/stores/expenseChanges";
import * as safeArea from "react-native-safe-area-context";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { Alert } from "react-native";

import { fireEvent, renderRouter, screen, waitFor, within } from "expo-router/testing-library";

import * as MediaLibrary from "expo-media-library/legacy";
import * as Sharing from "expo-sharing";

import {
  createBankAccountRepository,
  createCategoryRepository,
  createGroupExpenseRepository,
  createGroupRepository,
  createProfileRepository,
  createSettlementRepository,
  createTransactionRepository,
} from "@/db/repositories";
import { settlementPayments } from "@/db/schema";
import { layout } from "@/theme";
import { useThemeStore } from "@/stores/theme";
import { darkColors, lightColors } from "@/theme/tokens";
import { StyleSheet } from "react-native";
import { loadOverview } from "@/lib/stats/loadOverview";
import type { AnyDb } from "@/db/seed";
import { generateVietQr, parseVietQr } from "@/lib/vietqr";
import { openTestDb } from "@/db/testing/testDb";

jest.mock("@expo-google-fonts/inter", () => ({ useFonts: () => [true, null] }));
jest.mock("@/db/DatabaseProvider", () => ({
  DatabaseProvider: ({ children }: { children: React.ReactNode }) => children,
}));
// The hidden transfer image: no real SVG export in Jest.
jest.mock("@/components/share/QrImageTemplate", () => {
  const { View } = require("react-native");
  return {
    QrImageTemplate: ({ getRef }: { getRef?: (r: unknown) => void }) => {
      getRef?.({ toDataURL: (cb: (d: string) => void) => cb("BASE64PNG") });
      return <View testID="qr-image-template" />;
    },
  };
});
jest.mock("@/db/client", () => {
  const db = new Proxy({}, { get: (_t, key) => (global.__GSFX_TEST_DB__ as never)[key] });
  return { db };
});

declare global {
  var __GSFX_TEST_DB__: object;
}

let file: string;
beforeEach(() => {
  file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "mm-gsfx-")), "test.db");
  global.__GSFX_TEST_DB__ = openTestDb(file).db;
});
const realFetch = global.fetch;
afterEach(() => {
  jest.restoreAllMocks();
  global.fetch = realFetch;
});

const d = () => openTestDb(file).db as unknown as AnyDb;

async function setup(names = ["An", "Bình"], withAccount = false) {
  await createProfileRepository(d()).setDisplayName("Hoàng");
  if (withAccount) {
    await createBankAccountRepository(d()).addAccount({
      bank_bin: "970423",
      account_no: "0123456789",
      account_name: "HOANG LE",
    });
  }
  const g = await createGroupRepository(d()).createGroup({
    name: "New York",
    members: names,
    currency: "USD",
    exchange_rate: 260_000_000,
  });
  return { g, me: g.members[0].id, an: g.members[1].id, binh: g.members[2]?.id };
}
async function expense(groupId: string, payer: string, amount: number, members: string[], note: string) {
  await createGroupExpenseRepository(d()).createGroupExpense({
    groupId,
    amount,
    payerMemberId: payer,
    splitMode: "equal",
    shares: members.map((memberId) => ({ memberId })),
    occurredAt: "2026-11-20T08:00:00Z",
    note,
  });
}
async function open(id: string) {
  await renderRouter("./app", { initialUrl: `/group/summary?id=${id}` });
  await screen.findByTestId("screen-group-summary");
}
const rowTexts = (testID: string) =>
  within(screen.getByTestId(testID))
    .getAllByText(/.*/)
    .map((n) => String(([] as unknown[]).concat(n.props.children).join("")));
const overviewTotals = async () => {
  const repos = {
    transactions: createTransactionRepository(d()),
    categories: createCategoryRepository(d()),
    groupExpenses: createGroupExpenseRepository(d()),
  };
  const o = (await loadOverview(repos as never, { now: new Date("2026-11-22T05:00:00Z") })).overview;
  return { expense: o.expenseTotal, income: o.incomeTotal };
};
/** "Đã trả" on a row, then save: the prefilled full amount, or `typed`. */
async function pay(memberId: string, typed?: string) {
  await fireEvent.press(await screen.findByTestId(`mark-paid-${memberId}`));
  await screen.findByTestId("partial-pay-sheet");
  if (typed !== undefined) await fireEvent.changeText(screen.getByTestId("partial-pay-input"), typed);
  await fireEvent.press(screen.getByTestId("partial-pay-save"));
}
const text = (testID: string) => {
  const flat = (n: unknown): string => (typeof n === "string" ? n : Array.isArray(n) ? n.map(flat).join("") : "");
  return flat(screen.getByTestId(testID).props.children);
};

function expectFxPill(colors: typeof lightColors, original: boolean) {
  const box = screen.getByTestId("summary-remaining-box");
  const style = StyleSheet.flatten(box.props.style);
  expect(style).toMatchObject({
    flexDirection: "row",
    alignItems: "baseline",
    paddingVertical: 9,
    paddingLeft: 14,
    borderRadius: 14,
    backgroundColor: colors.primarySoft,
  });
  expect(style.justifyContent).toBeUndefined();
  expect(layout.screenPadding + style.paddingRight).toBeGreaterThanOrEqual(layout.mateRight + layout.mateButtonSize);
  const value = StyleSheet.flatten(screen.getByTestId("summary-remaining").props.style);
  expect(value).toMatchObject({ fontSize: 16, color: colors.primary });
  const kids = within(box).getAllByText(/.*/);
  expect(kids).toHaveLength(original ? 3 : 2);
  expect(StyleSheet.flatten(kids[0].props.style)).toMatchObject({ fontSize: 13, color: colors.primary });
  if (original) {
    expect(StyleSheet.flatten(kids[2].props.style)).toMatchObject({ fontSize: 12, color: colors.primary });
  }
}

describe("Tổng kết nhóm ngoại tệ (#880)", () => {
  afterEach(() => useThemeStore.setState({ preference: "light", hydrated: true }));

  it.each([
    ["light", lightColors],
    ["dark", darkColors],
  ] as const)("#1017: subtitle shows the member count in %s", async (preference, colors) => {
    useThemeStore.setState({ preference, hydrated: true });
    const { g } = await setup();
    await open(g.id);
    const sub = screen.getByTestId("summary-subtitle");
    expect(sub.props.children).toBe("New York · 3 người");
    expect(StyleSheet.flatten(sub.props.style).color).toBe(colors.textMuted);
  });

  it.each([
    ["light", lightColors],
    ["dark", darkColors],
  ] as const)("#1060: Còn phải thu is the compact one-row FX pill in %s", async (preference, colors) => {
    useThemeStore.setState({ preference, hydrated: true });
    const { g, me, binh } = await setup();
    await expense(g.id, me, 7100, [me, binh], "Taxi");
    await open(g.id);
    await waitFor(() => expect(screen.getByTestId("summary-remaining-box")).toBeTruthy());
    expectFxPill(colors, true);
    const kids = within(screen.getByTestId("summary-remaining-box")).getAllByText(/.*/);
    expect(kids.map((n) => String(n.props.children))).toEqual(["Còn phải thu", "923.000đ", "35,50 USD"]);
  });

  it("AC1-AC3: debts in VND with the original below, table dual, rate once", async () => {
    const { g, me, an, binh } = await setup();
    await expense(g.id, me, 7100, [me, binh], "Taxi");
    await expense(g.id, an, 2000, [an, me], "Cà phê");
    await open(g.id);
    await waitFor(() => expect(screen.getByTestId(`settle-item-${binh}`)).toBeTruthy());
    expect(rowTexts(`settle-item-${binh}`)).toContain("Bình trả Tôi 923.000đ");
    expect(text(`settle-original-${binh}`)).toBe("35,50 USD");
    expect(rowTexts(`settle-item-${an}`)).toContain("Tôi trả An 260.000đ");
    expect(text(`settle-original-${an}`)).toBe("10,00 USD");
    expect(screen.queryByTestId(`qr-${an}`)).toBeNull();
    expect(screen.getByTestId(`qr-${binh}`)).toBeTruthy();
    // table: original without code, VND line under it
    const meRow = rowTexts(`summary-row-${me}`);
    expect(meRow).toContain("71,00");
    expect(meRow).toContain("≈ 1.846.000");
    expect(rowTexts(`summary-row-${binh}`)).toContain("−35,50");
    expect(rowTexts(`summary-row-${binh}`)).toContain("≈ −923.000");
    // the rate appears once, in the total area
    expect(screen.getAllByText("1 USD = 26.000đ")).toHaveLength(1);
    expect(screen.getAllByText("Dòng nhỏ là tiền Việt. Bấm tên để xem từng khoản.")).toHaveLength(1);
    expect(text("summary-total-vnd")).toBe("≈ 2.366.000đ");
    expect(text("summary-remaining")).toBe("923.000đ");
    expect(text("summary-remaining-original")).toBe("35,50 USD");
  });

  it.each([
    ["light", lightColors],
    ["dark", darkColors],
  ] as const)("#1032: ≈ lines are one muted line in %s", async (preference, colors) => {
    useThemeStore.setState({ preference, hydrated: true });
    const { g, me, binh } = await setup();
    await expense(g.id, me, 7100, [me, binh], "Taxi");
    await open(g.id);
    for (const part of ["paid", "owed", "balance"]) {
      const sub = screen.getByTestId(`summary-sub-${binh}-${part}`);
      const style = StyleSheet.flatten(sub.props.style);
      expect(sub.props.numberOfLines).toBe(1);
      expect(sub.props.adjustsFontSizeToFit).toBe(true);
      expect(style.fontSize).toBe(11);
      expect(style.color).toBe(colors.textMuted);
      expect(String(sub.props.children)).toMatch(/^≈ /);
    }
  });

  it("#1032: main amounts and the balance stay on one line (no amount clipped under Mate)", async () => {
    const { g, me, binh } = await setup();
    await expense(g.id, me, 7100, [me, binh], "Taxi");
    await open(g.id);
    for (const part of ["paid", "owed", "balance"]) {
      const num = screen.getByTestId(`summary-num-${binh}-${part}`);
      expect(num.props.numberOfLines).toBe(1);
      expect(num.props.adjustsFontSizeToFit).toBe(true);
    }
  });

  it("#1032: fx table follows FxSummary.dc.html (columns 0.8/1/1/1.1, rows 6, head 7)", async () => {
    const { g, me, binh } = await setup();
    await expense(g.id, me, 7100, [me, binh], "Taxi");
    await open(g.id);
    const row = screen.getByTestId(`summary-row-${binh}`);
    const rs = StyleSheet.flatten(row.props.style);
    expect(rs.paddingVertical).toBe(6);
    expect(rs.gap).toBe(6);
    expect(rs.alignItems).toBe("center");
    const cells = within(row).getByTestId(`summary-sub-${binh}-paid`).parent!;
    expect(StyleSheet.flatten(cells.props.style)).toMatchObject({ flex: 1, alignItems: "flex-end", gap: 1 });
    const head = screen.getByTestId("summary-table");
    expect(StyleSheet.flatten(head.props.style).paddingVertical).toBe(7);
    expect(StyleSheet.flatten(within(head).getByText("USD").props.style).flex).toBe(0.8);
  });

  it("member sheet shows each amount with its ≈ line and one caption", async () => {
    const { g, me, binh } = await setup();
    await expense(g.id, me, 7100, [me, binh], "Taxi");
    await open(g.id);
    await fireEvent.press(await screen.findByTestId(`summary-row-${binh}`));
    await screen.findByTestId("member-expenses-sheet");
    expect(screen.getAllByText("71,00 USD").length).toBeGreaterThan(0);
    expect(screen.getAllByText("≈ 1.846.000đ").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Dòng nhỏ là tiền Việt.")).toHaveLength(1);
  });

  it("a group without a rate keeps the plain render (no ≈ lines)", async () => {
    const g = await createGroupRepository(d()).createGroup({ name: "X", members: ["An"], currency: "USD" });
    await open(g.id);
    expect(screen.queryByTestId("summary-fx-total")).toBeNull();
  });

  describe("pay back in VND (#882)", () => {
    const payload = () => parseVietQr(screen.getByTestId("qr-popup-code").props.accessibilityLabel);
    const seed = async () => {
      const r = await setup(["An", "Bình"], true);
      await expense(r.g.id, r.me, 7100, [r.me, r.binh!], "Taxi");
      await expense(r.g.id, r.an, 2000, [r.an, r.me], "Cà phê");
      return r;
    };

    it("AC1: the QR carries 923.000đ and the message, with the original below", async () => {
      const { g, binh } = await seed();
      await open(g.id);
      await fireEvent.press(await screen.findByTestId(`qr-${binh}`));
      await screen.findByTestId("qr-popup-code");
      const p = payload();
      expect(p.kind === "vietqr" && p.amount).toBe(923000);
      expect(p.kind === "vietqr" && p.message).toBe("New York Binh");
      expect(text("qr-popup-original")).toBe("35,50 USD");
    });

    it("AC2: partial payment in VND, QR follows the remaining, Hoàn tác restores it, bad amounts rejected", async () => {
      const { g, binh } = await seed();
      await open(g.id);
      await fireEvent.press(await screen.findByTestId(`mark-paid-${binh}`));
      await screen.findByTestId("partial-pay-sheet");
      expect(text("partial-pay-original")).toBe("35,50 USD");
      for (const bad of ["0", "923001"]) {
        await fireEvent.changeText(screen.getByTestId("partial-pay-input"), bad);
        expect(screen.getByTestId("partial-pay-error")).toBeTruthy();
        expect(screen.getByTestId("partial-pay-save").props.accessibilityState?.disabled).toBe(true);
      }
      await fireEvent.changeText(screen.getByTestId("partial-pay-input"), "500000");
      await fireEvent.press(screen.getByTestId("partial-pay-save"));
      await waitFor(() => expect(rowTexts(`settle-item-${binh}`)).toContain("Bình trả Tôi 423.000đ"));
      const stored = await (d() as never as { select: () => { from: (t: unknown) => Promise<{ amount: number }[]> } })
        .select()
        .from(settlementPayments);
      expect(stored.map((x) => x.amount)).toEqual([500000]);
      expect(text(`settle-paid-${binh}`)).toBe("Đã trả 500.000đ");
      expect(text(`settle-original-${binh}`)).toBe("16,27 USD");
      await fireEvent.press(screen.getByTestId(`qr-${binh}`));
      await screen.findByTestId("qr-popup-code");
      const p = payload();
      expect(p.kind === "vietqr" && p.amount).toBe(423000);
      expect(text("qr-popup-original")).toBe("16,27 USD");
      await fireEvent.press(screen.getByTestId("qr-popup-close"));
      await fireEvent.press(await screen.findByTestId(/undo-paid-/));
      await waitFor(() => expect(rowTexts(`settle-item-${binh}`)).toContain("Bình trả Tôi 923.000đ"));
    });

    it("AC3: Tôi trả An has Đã trả but no QR, and a partial payment keeps the rest", async () => {
      const { g, an } = await seed();
      await open(g.id);
      expect(screen.queryByTestId(`qr-${an}`)).toBeNull();
      await fireEvent.press(await screen.findByTestId(`mark-paid-${an}`));
      await screen.findByTestId("partial-pay-sheet");
      await fireEvent.changeText(screen.getByTestId("partial-pay-input"), "100000");
      await fireEvent.press(screen.getByTestId("partial-pay-save"));
      await waitFor(() => expect(rowTexts(`settle-item-${an}`)).toContain("Tôi trả An 160.000đ"));
      expect(text(`settle-paid-${an}`)).toBe("Đã trả 100.000đ");
      expect(text("summary-rate-locked")).toContain("Khoá vì Tôi đã trả");
    });
  });
});
