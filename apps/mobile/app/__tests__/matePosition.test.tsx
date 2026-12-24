import { Keyboard, StyleSheet } from "react-native";
import { router } from "expo-router";
import { act, fireEvent, renderRouter, screen } from "expo-router/testing-library";

import { createGroupExpenseRepository, createGroupRepository } from "@/db/repositories";
import type { AnyDb } from "@/db/seed";
import { openTestDb } from "@/db/testing/testDb";
import { useMateLayout } from "@/stores/mateLayout";
import { useThemeStore } from "@/stores/theme";
import { layout } from "@/theme";
import { darkColors, lightColors } from "@/theme/tokens";

jest.mock("@expo-google-fonts/inter", () => ({ useFonts: () => [true, null] }));
jest.mock("@/db/DatabaseProvider", () => ({
  DatabaseProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@/db/client", () => {
  const db = new Proxy({}, { get: (_t, key) => (global.__MATE_POS_TEST_DB__ as never)[key] });
  return { db };
});

declare global {
  var __MATE_POS_TEST_DB__: object;
}

type Node = ReturnType<typeof screen.getByTestId>;

const PAY_URL =
  "/pay-confirm?kind=vietqr&bankName=TPBank&bankBin=970423&account=0123456789&name=QUAN%20AN&amount=55000";

let groupId: string;
let expenseId: string;

beforeEach(async () => {
  global.__MATE_POS_TEST_DB__ = openTestDb().db;
  const db = global.__MATE_POS_TEST_DB__ as unknown as AnyDb;
  const g = await createGroupRepository(db).createGroup({ name: "Đà Lạt", members: ["An"] });
  groupId = g.id;
  const expense = await createGroupExpenseRepository(db).createGroupExpense({
    groupId,
    amount: 200_000,
    payerMemberId: g.members[0].id,
    splitMode: "equal",
    shares: g.members.map((m) => ({ memberId: m.id })),
    occurredAt: "2026-11-20T08:00:00Z",
    note: "Ăn tối",
  });
  expenseId = expense.id;
});
afterEach(() => {
  jest.restoreAllMocks();
  useMateLayout.setState({ footerOffset: 0, owner: null });
  useThemeStore.setState({ preference: "auto", hydrated: false });
});

const mateRight = (): number => StyleSheet.flatten(screen.getByTestId("mate-button").props.style).right;

const mateBottom = (): number => StyleSheet.flatten(screen.getByTestId("mate-button").props.style).bottom;

/** The page footer: the nearest parent of one of its buttons that reports its height. */
function footerOf(buttonID: string): Node {
  let node: Node | null = screen.getByTestId(buttonID);
  while (node && !node.props.onLayout) node = node.parent as Node | null;
  if (!node) throw new Error(`the footer of ${buttonID} does not report its height`);
  return node;
}
const layOut = (buttonID: string, height: number) =>
  fireEvent(footerOf(buttonID), "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 390, height } } });

function scrollPadding(screenID: string): number {
  // The largest one is the page's own list: chip rows and other inner lists have no bottom padding.
  const lists = screen.getByTestId(screenID).queryAll((n) => n.props.contentContainerStyle !== undefined);
  return Math.max(...lists.map((n) => Number(StyleSheet.flatten(n.props.contentContainerStyle).paddingBottom ?? 0)));
}

async function open(url: string, screenID: string) {
  await renderRouter("./app", { initialUrl: url });
  await screen.findByTestId(screenID, {}, { timeout: 5000 });
}

// Footer heights and Mate offsets as drawn in docs/design/screens (1 px border included).
const FOOTERS: [string, () => string, string, string, number][] = [
  ["Tổng kết", () => `/group/summary?id=${groupId}`, "screen-group-summary", "summary-send", 112],
  ["Gửi tổng kết", () => `/group/share-summary?id=${groupId}`, "screen-share-summary", "share-summary-share", 95],
  ["Nhìn lại chuyến đi", () => `/group/recap?id=${groupId}`, "screen-trip-recap", "trip-recap-share", 95],
  ["Chi tiết khoản chi", () => `/transaction/${expenseId}`, "screen-transaction-detail", "detail-delete", 93],
  ["Tạo nhóm", () => "/group/edit", "screen-group-edit", "group-save", 95],
  ["Sửa nhóm", () => `/group/edit?id=${groupId}`, "screen-group-edit", "group-save", 95],
  ["Xác nhận thanh toán", () => PAY_URL, "screen-pay-confirm", "pay-submit", 134],
];

describe("Mate button position (#661)", () => {
  it.each(FOOTERS)("%s: sits 16 px above the footer, which sits above the tab bar", async (...row) => {
    const [, url, screenID, button, height] = row;
    await open(url(), screenID);
    await screen.findByTestId(button);
    expect(mateBottom()).toBe(layout.tabBarHeight + 16);
    expect(mateRight()).toBe(layout.mateRight);
    await layOut(button, height);
    expect(mateBottom()).toBe(layout.tabBarHeight + height + 16);
  });

  it("Tài khoản nhận tiền: rises with the form's footer and drops back on the list", async () => {
    await open("/bank-accounts", "screen-bank-accounts");
    expect(mateBottom()).toBe(layout.tabBarHeight + 16);
    await fireEvent.press(await screen.findByTestId("account-add"));
    await layOut("account-save", 95);
    expect(mateBottom()).toBe(layout.tabBarHeight + 95 + 16);
    await fireEvent.press(screen.getByTestId("bank-accounts-back"));
    expect(screen.queryByTestId("account-save")).toBeNull();
    expect(mateBottom()).toBe(layout.tabBarHeight + 16);
  });

  it("returns to the tab bar when a page without a footer opens on top", async () => {
    await open(`/transaction/${expenseId}`, "screen-transaction-detail");
    await screen.findByTestId("detail-delete");
    await layOut("detail-delete", 93);
    await act(async () => router.push("/settings"));
    await screen.findByTestId("screen-settings");
    expect(mateBottom()).toBe(layout.tabBarHeight + 16);
  });

  it.each([
    ["with a footer", (): string => `/transaction/${expenseId}`, "screen-transaction-detail"],
    ["without a footer", (): string => "/settings", "screen-settings"],
  ] as const)("a page %s: hidden with the tab bar while the keyboard is open", async (_, url, screenID) => {
    const handlers: Record<string, ((e: never) => void)[]> = {};
    jest.spyOn(Keyboard, "addListener").mockImplementation((event, handler) => {
      (handlers[event] ??= []).push(handler as (e: never) => void);
      return { remove: jest.fn() } as never;
    });
    const emit = (event: string) => act(async () => handlers[event].forEach((h) => h(undefined as never)));
    await open(url(), screenID);
    const footer = screenID === "screen-transaction-detail" ? 93 : 0;
    if (footer) {
      await screen.findByTestId("detail-delete");
      await layOut("detail-delete", footer);
    }
    await emit("keyboardDidShow");
    expect(screen.queryByTestId("mate-button")).toBeNull();
    expect(screen.queryByTestId("bottom-bar")).toBeNull();
    await emit("keyboardDidHide");
    expect(mateBottom()).toBe(layout.tabBarHeight + footer + 16);
  });

  it.each(["/group/edit", "/group/edit?id=GROUP"])("%s: shows the bottom bar under the footer (#709)", async (url) => {
    await open(url.replace("GROUP", groupId), "screen-group-edit");
    expect(screen.getByTestId("bottom-bar")).toBeTruthy();
    expect(screen.getByTestId("mate-button")).toBeTruthy();
  });

  it("Tạo nhóm: bar, Mate and footer hide while the keyboard is open and return after (#709)", async () => {
    const handlers: Record<string, ((e: never) => void)[]> = {};
    jest.spyOn(Keyboard, "isVisible").mockReturnValue(true);
    jest.spyOn(Keyboard, "addListener").mockImplementation((event, handler) => {
      (handlers[event] ??= []).push(handler as (e: never) => void);
      return { remove: jest.fn() } as never;
    });
    const emit = (event: string) => act(async () => handlers[event].forEach((h) => h(undefined as never)));
    await open("/group/edit", "screen-group-edit");
    await screen.findByTestId("group-save");
    await layOut("group-save", 95);
    await fireEvent(screen.getByTestId("group-name"), "focus");
    await emit("keyboardDidShow");
    expect(screen.queryByTestId("bottom-bar")).toBeNull();
    expect(screen.queryByTestId("mate-button")).toBeNull();
    expect(screen.queryByTestId("group-save")).toBeNull();
    await emit("keyboardDidHide");
    expect(screen.getByTestId("bottom-bar")).toBeTruthy();
    await screen.findByTestId("group-save");
    await layOut("group-save", 95);
    expect(mateBottom()).toBe(layout.tabBarHeight + 95 + 16);
  });
});

describe("scroll content clears the Mate button (#661)", () => {
  it.each([
    ["/", "screen-overview"],
    ["/groups", "screen-groups"],
    ["/history", "screen-history"],
    ["/profile", "screen-profile"],
    ["/settings", "screen-settings"],
    ["/backup", "screen-backup"],
    ["/categories", "screen-categories"],
    ["/payment-apps", "screen-payment-apps"],
    ["/stats", "screen-stats"],
    ["/bank-accounts", "screen-bank-accounts"],
  ])("%s ends at least 76 px above the tab bar", async (url, screenID) => {
    await open(url, screenID);
    expect(scrollPadding(screenID)).toBeGreaterThanOrEqual(layout.mateClearance);
  });

  // The Xác nhận thanh toán footer is below its scroll view; the others overlay the end of the content.
  it.each(FOOTERS)("%s ends at least 76 px above the footer", async (...row) => {
    const [, url, screenID, button, height] = row;
    await open(url(), screenID);
    await screen.findByTestId(button);
    const overlay = StyleSheet.flatten(footerOf(button).props.style).position === "absolute" ? height : 0;
    expect(scrollPadding(screenID)).toBeGreaterThanOrEqual(overlay + layout.mateClearance);
  });
});

describe("Chi tiết khoản chi footer (TxnDetail design)", () => {
  it.each([
    ["light", lightColors],
    ["dark", darkColors],
  ] as const)("%s: full-width bar with a top border", async (preference, colors) => {
    useThemeStore.setState({ preference, hydrated: true });
    await open(`/transaction/${expenseId}`, "screen-transaction-detail");
    await screen.findByTestId("detail-delete");
    expect(footerOf("detail-delete")).toHaveStyle({
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: colors.surface,
      borderTopWidth: 1,
      borderTopColor: colors.border,
      paddingHorizontal: 20,
      paddingTop: 12,
      paddingBottom: 28,
    });
  });
});

describe("PayConfirm keeps controls out of the Mate column (#914)", () => {
  it.each([
    ["light", lightColors],
    ["dark", darkColors],
  ])("pay app row leaves the Mate column free (%s)", async (theme) => {
    useThemeStore.setState({ mode: theme as "light" | "dark" } as never);
    await open(PAY_URL, "screen-pay-confirm");
    await screen.findByTestId("pay-submit");
    const inset = layout.mateColumn - layout.screenPadding;
    const row = StyleSheet.flatten(screen.getByTestId("pay-app-row").props.style);
    expect(row.paddingRight).toBeGreaterThanOrEqual(inset);
    expect(screen.getByTestId("pay-app-change")).toBeTruthy();
    // Group card "Đổi ›", note row and category chips get the same inset.
    const card = StyleSheet.flatten(screen.getByTestId("target-line").props.style);
    expect(card.paddingRight).toBeGreaterThanOrEqual(14 + inset);
    for (const id of ["pay-note-row", "pay-chips"]) {
      const el = StyleSheet.flatten(screen.getByTestId(id).props.style);
      expect(el.paddingRight).toBeGreaterThanOrEqual(inset);
    }
  });
});
