import { StyleSheet } from "react-native";
import { renderRouter, screen, within } from "expo-router/testing-library";

import { createBankAccountRepository, createGroupExpenseRepository, createGroupRepository } from "@/db/repositories";
import type { AnyDb } from "@/db/seed";
import { openTestDb } from "@/db/testing/testDb";
import { groupIcons } from "@/lib/group/icons";
import { useThemeStore } from "@/stores/theme";
import { catId } from "@/testing/repoTestUtils";
import { tokensFor, type ThemeScheme } from "@/theme/tokens";

jest.mock("@expo-google-fonts/inter", () => ({ useFonts: () => [true, null] }));
jest.mock("@/db/DatabaseProvider", () => ({
  DatabaseProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@/db/client", () => {
  const db = new Proxy({}, { get: (_t, key) => (global.__TILES_TEST_DB__ as never)[key] });
  return { db };
});
jest.mock("@/components/group/GroupIconTile", () => {
  const { View } = require("react-native");
  return { GroupGlyph: ({ color }: { color: string }) => <View testID="glyph" color={color} /> };
});

declare global {
  var __TILES_TEST_DB__: object;
}

const db = () => global.__TILES_TEST_DB__ as unknown as AnyDb;
beforeEach(() => {
  global.__TILES_TEST_DB__ = openTestDb().db;
});
afterEach(() => useThemeStore.setState({ preference: "auto", hydrated: false }));

describe.each<ThemeScheme>(["light", "dark"])("#670 icon tiles on screens in the %s theme", (scheme) => {
  const { colors, pastels } = tokensFor(scheme);
  async function open(url: string, id: string) {
    useThemeStore.setState({ preference: scheme, hydrated: true });
    await renderRouter("./app", { initialUrl: url });
    return screen.findByTestId(id, {}, { timeout: 5000 });
  }
  const bg = (id: string) => StyleSheet.flatten(screen.getByTestId(id).props.style).backgroundColor;

  it("Nhóm: the group icon on a surface tile, on a card in its pair", async () => {
    const g = await createGroupRepository(db()).createGroup({ name: "Biển", members: ["An"], icon: "sea" });
    const tile = await open("/groups", `group-tile-${g.id}`);
    expect(bg(`group-tile-${g.id}`)).toBe(colors.surface);
    expect(bg(`group-card-${g.id}`)).toBe(pastels.blue.bg);
    expect(within(tile).getByTestId("glyph").props.color).toBe(pastels.blue.fg);
  });

  it("Tạo nhóm: the icon choices", async () => {
    await open("/group/edit", "group-icon-mountain");
    for (const i of groupIcons) {
      const button = screen.getByTestId(`group-icon-${i.key}`);
      expect(within(button).getByTestId("glyph").props.color).toBe(pastels[i.tone].fg);
    }
  });

  it("Tài khoản nhận tiền: the bank tile", async () => {
    const a = await createBankAccountRepository(db()).addAccount({
      bank_bin: "970407",
      account_no: "190345676789",
      account_name: "HOANG LE",
    });
    const tile = await open("/bank-accounts", `account-tile-${a.id}`);
    expect(bg(`account-tile-${a.id}`)).toBe(pastels.red.bg);
    expect(StyleSheet.flatten(within(tile).getByText("TCB").props.style).color).toBe(pastels.red.fg);
  });

  it("Lịch sử: the category's pair and initials", async () => {
    const g = await createGroupRepository(db()).createGroup({ name: "Đà Lạt", members: ["An"] });
    const { id } = await createGroupExpenseRepository(db()).createGroupExpense({
      groupId: g.id,
      amount: 100_000,
      payerMemberId: g.members[0].id,
      splitMode: "equal",
      shares: g.members.map((m) => ({ memberId: m.id })),
      occurredAt: new Date().toISOString(),
      categoryId: catId("Lưu trú"),
      note: "Khách sạn",
    });
    const tile = await open("/history", `history-tile-${id}`);
    expect(bg(`history-tile-${id}`)).toBe(pastels.violet.bg);
    expect(StyleSheet.flatten(within(tile).getByText("LT").props.style).color).toBe(pastels.violet.fg);
  });
});
