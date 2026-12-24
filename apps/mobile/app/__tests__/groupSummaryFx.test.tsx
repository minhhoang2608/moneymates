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
import { layout } from "@/theme";
import { StyleSheet } from "react-native";
import { loadOverview } from "@/lib/stats/loadOverview";
import type { AnyDb } from "@/db/seed";
import { generateVietQr } from "@/lib/vietqr";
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

describe("Tổng kết nhóm ngoại tệ (#880)", () => {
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
});
