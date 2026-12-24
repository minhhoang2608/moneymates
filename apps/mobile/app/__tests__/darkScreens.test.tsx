import { StyleSheet } from "react-native";
import { fireEvent } from "@testing-library/react-native";
import { renderRouter, screen } from "expo-router/testing-library";

import { createGroupExpenseRepository, createGroupRepository } from "@/db/repositories";
import type { AnyDb } from "@/db/seed";
import { openTestDb } from "@/db/testing/testDb";
import { useThemeStore } from "@/stores/theme";
import { camera, darkColors, lightColors } from "@/theme/tokens";

jest.mock("@expo-google-fonts/inter", () => ({ useFonts: () => [true, null] }));
jest.mock("@/db/DatabaseProvider", () => ({
  DatabaseProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@/db/client", () => {
  const db = new Proxy({}, { get: (_t, key) => (global.__DARK_TEST_DB__ as never)[key] });
  return { db };
});

declare global {
  var __DARK_TEST_DB__: object;
}

beforeEach(() => {
  global.__DARK_TEST_DB__ = openTestDb().db;
  useThemeStore.setState({ preference: "dark", hydrated: true });
});

const THEMED: [string, string][] = [
  ["/", "screen-overview"],
  ["/groups", "screen-groups"],
  ["/history", "screen-history"],
  ["/profile", "screen-profile"],
  ["/settings", "screen-settings"],
  ["/stats", "screen-stats"],
  ["/categories", "screen-categories"],
  ["/payment-apps", "screen-payment-apps"],
  ["/bank-accounts", "screen-bank-accounts"],
  ["/group/summary", "screen-group-summary"],
  ["/group/share-summary", "screen-share-summary"],
  ["/group/missing-id", "screen-group-detail"],
  ["/transaction/missing-id", "screen-transaction-detail"],
];

const CAMERA: [string, string][] = [["/scan", "screen-scan"]];

function rootBackground(testID: string) {
  return StyleSheet.flatten(screen.getByTestId(testID).props.style).backgroundColor;
}

describe("screens render with dark tokens", () => {
  it.each(THEMED)("%s uses the dark background", async (url, testID) => {
    await renderRouter("./app", { initialUrl: url });
    await screen.findByTestId(testID, {}, { timeout: 5000 });
    const bg = rootBackground(testID);
    expect(bg).toBe(darkColors.background);
    expect(bg).not.toBe(lightColors.background);
    expect(bg).not.toBe(lightColors.surface);
  });

  it.each(CAMERA)("%s keeps the camera background", async (url, testID) => {
    await renderRouter("./app", { initialUrl: url });
    await screen.findByTestId(testID, {}, { timeout: 5000 });
    expect(rootBackground(testID)).toBe(camera.bg);
  });
});

describe("Chưa quy đổi row in Lịch sử and Thống kê uses dark tokens (#898 AC5)", () => {
  it.each([
    ["/history", "screen-history", "history-unconverted-row"],
    ["/stats", "screen-stats", "stats-unconverted-row"],
  ])("%s", async (url, testID, rowId) => {
    const d = global.__DARK_TEST_DB__ as unknown as AnyDb;
    const g = await createGroupRepository(d).createGroup({
      name: "New York",
      currency: "USD",
      exchange_rate: null,
      members: ["An"],
    });
    const [me, an] = g.members.map((m) => m.id);
    await createGroupExpenseRepository(d).createGroupExpense({
      groupId: g.id,
      amount: 24_000,
      payerMemberId: me,
      splitMode: "equal",
      shares: [{ memberId: me }, { memberId: an }],
      occurredAt: new Date().toISOString(),
    });
    await renderRouter("./app", { initialUrl: url });
    await screen.findByTestId(rowId, {}, { timeout: 5000 });
    expect(rootBackground(testID)).toBe(darkColors.background);
    const row = StyleSheet.flatten(screen.getByTestId(rowId).props.style);
    expect(row.backgroundColor).toBe(darkColors.surface);
  });
});

describe("Thêm chi tiêu sheet renders with theme tokens in both themes (#552 AC6)", () => {
  it.each([
    ["dark", darkColors],
    ["light", lightColors],
  ] as const)("%s: Nhập tay pane and the open amount pad", async (pref, colors) => {
    useThemeStore.setState({ preference: pref, hydrated: true });
    await renderRouter("./app", { initialUrl: "/transaction/new" });
    await screen.findByTestId("add-expense-panel", {}, { timeout: 5000 });
    expect(StyleSheet.flatten(screen.getByTestId("add-expense-panel").props.style).backgroundColor).toBe(
      colors.background,
    );
    await fireEvent(screen.getByTestId("amount-input"), "focus");
    await screen.findByTestId("amount-pad");
    expect(screen.getByTestId("amount-pad")).toBeTruthy();
  });
});

describe("Sửa khoản chi sheet renders with theme tokens in both themes (#556 AC4)", () => {
  it.each([
    ["dark", darkColors],
    ["light", lightColors],
  ] as const)("%s: panel, footer, danger outline on Xoá and Lưu lại", async (pref, colors) => {
    useThemeStore.setState({ preference: pref, hydrated: true });
    const db = global.__DARK_TEST_DB__ as unknown as AnyDb;
    const { id } = await createGroupRepository(db).createGroup({ name: "Đà Lạt", members: ["An"] });
    const { members } = await createGroupRepository(db).getGroup(id);
    const row = await createGroupExpenseRepository(db).createGroupExpense({
      groupId: id,
      amount: 100_000,
      payerMemberId: members[0].id,
      splitMode: "equal",
      shares: members.map((m) => ({ memberId: m.id })),
      occurredAt: "2026-11-05T03:00:00Z",
    });
    await renderRouter("./app", { initialUrl: `/transaction/new?transactionId=${row.id}` });
    await screen.findByTestId("delete-button", {}, { timeout: 5000 });
    const styleOf = (testID: string) => StyleSheet.flatten(screen.getByTestId(testID).props.style);
    expect(screen.getByText("Sửa khoản chi")).toBeTruthy();
    expect(styleOf("add-expense-panel").backgroundColor).toBe(colors.background);
    expect(styleOf("delete-button").borderColor).toBe(colors.danger);
    expect(StyleSheet.flatten(screen.getByText("Xoá").props.style).color).toBe(colors.danger);
    // Gradient button (#659): a flat background would mean it is disabled.
    expect(styleOf("save-button").backgroundColor).toBeUndefined();
  });
});
