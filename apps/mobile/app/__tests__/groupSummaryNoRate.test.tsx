import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { act } from "@testing-library/react-native";
import { router } from "expo-router";
import { fireEvent, renderRouter, screen, waitFor, within } from "expo-router/testing-library";

import {
  createBankAccountRepository,
  createGroupExpenseRepository,
  createGroupRepository,
  createProfileRepository,
} from "@/db/repositories";
import type { AnyDb } from "@/db/seed";
import { StyleSheet } from "react-native";
import { layout } from "@/theme";
import { lightColors } from "@/theme/tokens";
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
  const db = new Proxy({}, { get: (_t, key) => (global.__GSNR_TEST_DB__ as never)[key] });
  return { db };
});

declare global {
  var __GSNR_TEST_DB__: object;
}

let file: string;
beforeEach(() => {
  file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "mm-gsnr-")), "test.db");
  global.__GSNR_TEST_DB__ = openTestDb(file).db;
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
const disabled = (testID: string) => screen.getByTestId(testID).props.accessibilityState?.disabled === true;

describe("Tổng kết nhóm ngoại tệ chưa có tỷ giá (#881)", () => {
  it("AC1: USD only, row buttons absent, footer actions locked", async () => {
    const { g, me, an, binh } = await setup();
    await expense(g.id, me, 7100, [me, binh], "Taxi");
    await expense(g.id, an, 2000, [an, me], "Cà phê");
    await open(g.id);
    await waitFor(() => expect(screen.getByTestId(`settle-item-${binh}`)).toBeTruthy());
    expect(rowTexts(`settle-item-${binh}`)).toContain("Bình trả Tôi 35,50 USD");
    expect(screen.getByTestId("summary-subtitle").props.children).toBe("New York · 3 người");
    expect(screen.queryByText(/đ\b/)).toBeNull();
    expect(screen.queryByText(/≈/)).toBeNull();
    // #972: cells are bare ("35,50"), the first header cell says USD, headers align right like the numbers.
    expect(rowTexts(`summary-row-${binh}`).some((x) => x.includes("USD"))).toBe(false);
    expect(screen.getByText("Đã chi")).toHaveStyle({ textAlign: "right" });
    expect(screen.getByText("Phải chịu")).toHaveStyle({ textAlign: "right" });
    expect(screen.getByText("Chênh lệch")).toHaveStyle({ textAlign: "right" });
    expect(screen.queryByTestId(`qr-${binh}`)).toBeNull();
    expect(screen.queryByTestId(`mark-paid-${binh}`)).toBeNull();
    expect(screen.queryByTestId(`mark-paid-${an}`)).toBeNull();
    expect(screen.getAllByText("Chưa có tỷ giá").length).toBeGreaterThan(0);
    expect(screen.getByText("Thêm tỷ giá trong Sửa nhóm để đòi tiền bằng QR.")).toBeTruthy();
    expect(disabled("qr-group")).toBe(true);
    expect(disabled("summary-send")).toBe(true);
    expect(screen.getByTestId("qr-group")).toHaveStyle({ backgroundColor: lightColors.segmentBg });
    await fireEvent.press(screen.getByTestId("qr-group"));
    await fireEvent.press(screen.getByTestId("summary-send"));
    expect(screen).toHavePathname("/group/summary");
    expect(screen.queryByTestId("qr-popup")).toBeNull();
  });

  it("#1032: no-rate table uses rows of 9, head 7 and name column 0.8", async () => {
    const { g, me, binh } = await setup();
    await expense(g.id, me, 7100, [me, binh], "Taxi");
    await open(g.id);
    const rs = StyleSheet.flatten(screen.getByTestId(`summary-row-${binh}`).props.style);
    expect(rs.paddingVertical).toBe(9);
    expect(rs.alignItems).toBe("center");
    const head = screen.getByTestId("summary-table");
    expect(StyleSheet.flatten(head.props.style).paddingVertical).toBe(7);
    expect(StyleSheet.flatten(within(head).getByText("USD").props.style).flex).toBe(0.8);
    for (const part of ["paid", "owed", "balance"]) {
      const num = screen.getByTestId(`summary-num-${binh}-${part}`);
      expect(num.props.numberOfLines).toBe(1);
      expect(num.props.adjustsFontSizeToFit).toBe(true);
    }
  });

  it("#1060: Còn phải thu is the compact pill with the original amount only", async () => {
    const { g, me, binh } = await setup();
    await expense(g.id, me, 7100, [me, binh], "Taxi");
    await open(g.id);
    await waitFor(() => expect(screen.getByTestId("summary-remaining-box")).toBeTruthy());
    const box = screen.getByTestId("summary-remaining-box");
    const style = StyleSheet.flatten(box.props.style);
    expect(style).toMatchObject({
      flexDirection: "row",
      alignItems: "baseline",
      paddingVertical: 9,
      paddingLeft: 14,
      borderRadius: 14,
      backgroundColor: lightColors.primarySoft,
    });
    expect(style.justifyContent).toBeUndefined();
    expect(layout.screenPadding + style.paddingRight).toBeGreaterThanOrEqual(layout.mateRight + layout.mateButtonSize);
    expect(screen.queryByTestId("summary-remaining-original")).toBeNull();
    const kids = within(box).getAllByText(/.*/);
    expect(kids.map((n) => String(n.props.children))).toEqual(["Còn phải thu", "35,50 USD"]);
    expect(StyleSheet.flatten(screen.getByTestId("summary-remaining").props.style)).toMatchObject({
      fontSize: 16,
      color: lightColors.primary,
    });
  });

  it("AC2: Thêm tỷ giá opens Sửa nhóm; with a rate the VND view returns", async () => {
    const { g, me, binh } = await setup();
    await expense(g.id, me, 7100, [me, binh], "Taxi");
    await open(g.id);
    await fireEvent.press(await screen.findByTestId("summary-add-rate"));
    await waitFor(() => expect(screen).toHavePathname("/group/edit"));
    expect(screen).toHaveSearchParams({ id: g.id });
    await createGroupRepository(d()).updateGroup(g.id, { exchange_rate: 260_000_000 });
    await act(async () => router.back());
    await screen.findByTestId("screen-group-summary");
    await waitFor(() => expect(screen.getByText("1 USD = 26.000đ")).toBeTruthy());
    expect(rowTexts(`settle-item-${binh}`)).toContain("Bình trả Tôi 923.000đ");
    expect(screen.queryByTestId("summary-add-rate")).toBeNull();
    expect(disabled("qr-group")).toBe(false);
    expect(disabled("summary-send")).toBe(false);
  });

  it("AC3: a VND group has no Thêm tỷ giá and enabled actions", async () => {
    const g = await createGroupRepository(d()).createGroup({ name: "Đà Lạt", members: ["An"] });
    await open(g.id);
    expect(screen.queryByText("Thêm tỷ giá ›")).toBeNull();
    expect(screen.queryByTestId("summary-norate-total")).toBeNull();
    expect(disabled("qr-group")).toBe(false);
    expect(disabled("summary-send")).toBe(false);
  });
});
