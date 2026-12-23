import { render, screen, within } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { StyleSheet } from "react-native";

import { CategoryBadge } from "@/components/category/CategoryTile";
import { HistoryRow } from "@/components/history/HistoryRow";
import { DaySheet } from "@/components/home/DaySheet";
import { RecentExpenseRow } from "@/components/home/RecentExpenseRow";
import { ReceiptTargetRow } from "@/components/receipt/ReceiptTargetRow";
import { GroupCard } from "@/components/target/GroupCard";
import { TargetPickerSheet } from "@/components/target/TargetPickerSheet";
import type { TransactionRow } from "@/db/repositories";
import type { TransactionWithReceiptFlag } from "@/db/repositories/transactionRepository";
import { groupIcons } from "@/lib/group/icons";
import { grp, NOW } from "@/lib/target/testFixtures";
import { tokensFor, type PastelPair, type ThemeScheme } from "@/theme/tokens";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock("react-native-svg", () => {
  const React = require("react");
  const { View } = require("react-native");
  const box = ({ children }: { children?: React.ReactNode }) => <View>{children}</View>;
  return {
    __esModule: true,
    default: (props: object) => <View testID="svg" {...props} />,
    Circle: box,
    Defs: box,
    LinearGradient: box,
    Path: box,
    Rect: box,
    Stop: box,
  };
});
let mockScheme: ThemeScheme = "light";
jest.mock("@/theme/ThemeProvider", () => ({ useTheme: () => require("@/theme/tokens").tokensFor(mockScheme) }));

/** A category tile: pastel background with the initials in the matching colour. */
function expectInitials(id: string, initials: string, pair: PastelPair) {
  const tile = screen.getByTestId(id);
  expect(StyleSheet.flatten(tile.props.style).backgroundColor).toBe(pair.bg);
  expect(StyleSheet.flatten(within(tile).getByText(initials).props.style).color).toBe(pair.fg);
}
/** A group tile: pastel background with the glyph in the matching colour. */
function expectGlyph(id: string, pair: PastelPair) {
  const tile = screen.getByTestId(id);
  expect(StyleSheet.flatten(tile.props.style).backgroundColor).toBe(pair.bg);
  expect(within(tile).getByTestId("svg").props.stroke).toBe(pair.fg);
}

const txn = (id: string, category_id: string) =>
  ({
    id,
    type: "expense",
    amount: 55_000,
    my_share: 55_000,
    note: "Phở",
    source: "manual",
    category_id,
    group_id: "g1",
    occurred_at: "2026-12-20T05:00:00.000Z",
  }) as unknown as TransactionRow & TransactionWithReceiptFlag;

describe.each<ThemeScheme>(["light", "dark"])("#670 icon tiles in the %s theme", (scheme) => {
  const { colors, pastels } = tokensFor(scheme);
  const neutral = { bg: colors.segmentBg, fg: colors.textMuted };
  const mount = async (ui: ReactElement) => {
    mockScheme = scheme;
    await render(ui);
  };

  it("CategoryBadge", async () => {
    await mount(<CategoryBadge icon="LT" color="#5E3FA8" />);
    expectInitials("category-badge", "LT", pastels.violet);
    await screen.unmount();
    await mount(<CategoryBadge icon="K" color="#4B5563" />);
    expectInitials("category-badge", "K", neutral);
  });

  it("DaySheet", async () => {
    await mount(
      <DaySheet
        date="2026-12-20"
        rows={[txn("a", "food"), txn("b", "gone")]}
        loaded
        groupNames={{ g1: "Đà Lạt" }}
        categoryNames={{ food: "Ăn uống", gone: "Cũ" }}
        categoryTiles={{ food: { icon: "ĂU", color: "#0E7C66" } }}
        onChangeDate={jest.fn()}
        onClose={jest.fn()}
        onOpenExpense={jest.fn()}
        onOpenHistory={jest.fn()}
        onAdd={jest.fn()}
      />,
    );
    expectInitials("day-sheet-tile-a", "ĂU", pastels.green);
    expectInitials("day-sheet-tile-b", "CŨ", neutral);
  });

  it("HistoryRow shows the category's initials, not the title's", async () => {
    await mount(
      <>
        <HistoryRow txn={txn("a", "move")} categoryName="Di chuyển" categoryTile={{ icon: "DC", color: "#A0561A" }} />
        <HistoryRow txn={txn("b", "gone")} categoryName="" />
      </>,
    );
    expectInitials("history-tile-a", "DC", pastels.orange);
    expect(StyleSheet.flatten(screen.getByTestId("history-tile-a").props.style)).toMatchObject({
      width: 40,
      height: 40,
      borderRadius: 12,
    });
    expectInitials("history-tile-b", "?", neutral);
  });

  it("RecentExpenseRow", async () => {
    const expense = {
      id: "a",
      title: "Phở",
      amount: 55_000,
      myShare: 55_000,
      groupName: "Đà Lạt",
      payerName: "An",
      category: { icon: "MS", color: "#245E94" },
    };
    await mount(<RecentExpenseRow expense={expense as never} />);
    expectInitials("recent-tile-a", "MS", pastels.blue);
  });

  it.each(groupIcons.map((i) => [i.key, i.tone] as const))(
    "GroupCard, icon %s uses the %s pair",
    async (icon, tone) => {
      await mount(
        <GroupCard
          value={{ kind: "group", groupId: "g1", name: "Đà Lạt", icon, ended: false }}
          hasGroups
          onPress={jest.fn()}
          onCreateGroup={jest.fn()}
        />,
      );
      expectGlyph("group-card-tile", pastels[tone]);
    },
  );

  it("TargetPickerSheet", async () => {
    await mount(
      <TargetPickerSheet
        visible
        groups={[{ ...grp("lunch", "Ăn trưa"), icon: "food" }]}
        lastUsedByGroup={new Map()}
        now={NOW}
        selected={{ kind: "none" }}
        onSelect={jest.fn()}
        onClose={jest.fn()}
      />,
    );
    expectGlyph("target-tile-lunch", pastels.orange);
  });

  it("ReceiptTargetRow", async () => {
    const target = {
      target: { kind: "group", groupId: "g1", name: "Nhà trọ", icon: "home", ended: false },
      groups: [],
      lastUsedByGroup: new Map(),
      memberCounts: new Map(),
      now: NOW,
      choose: jest.fn(),
    };
    await mount(<ReceiptTargetRow target={target as never} categoryName="Ăn uống" />);
    expectGlyph("receipt-target-tile", pastels.violet);
  });
});
