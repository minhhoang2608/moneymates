import { act } from "react";
import { StyleSheet } from "react-native";
import { fireEvent, renderRouter, screen, within } from "expo-router/testing-library";

import {
  createGroupExpenseRepository,
  createGroupRepository,
  createSettlementRepository,
  type NewGroup,
} from "@/db/repositories";
import type { AnyDb } from "@/db/seed";
import { openTestDb } from "@/db/testing/testDb";
import { vi } from "@/i18n/vi";
import { useExpenseChanges } from "@/stores/expenseChanges";
import { useThemeStore } from "@/stores/theme";
import { tokensFor, type ThemeScheme } from "@/theme/tokens";

jest.mock("@expo-google-fonts/inter", () => ({ useFonts: () => [true, null] }));
jest.mock("@/db/DatabaseProvider", () => ({
  DatabaseProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@/db/client", () => {
  const db = new Proxy({}, { get: (_t, key) => (global.__GROUPS_PAGE_DB__ as never)[key] });
  return { db };
});
jest.mock("@/components/group/GroupIconTile", () => {
  const { View } = require("react-native");
  return { GroupGlyph: ({ color }: { color: string }) => <View testID="glyph" color={color} /> };
});

declare global {
  var __GROUPS_PAGE_DB__: object;
}

const db = () => global.__GROUPS_PAGE_DB__ as unknown as AnyDb;
beforeEach(() => {
  global.__GROUPS_PAGE_DB__ = openTestDb().db;
});
afterEach(() => useThemeStore.setState({ preference: "auto", hydrated: false }));

const create = (g: NewGroup) => createGroupRepository(db()).createGroup(g);
type Group = Awaited<ReturnType<typeof create>>;
/** An expense split equally by the whole group; `payer` is an index in the member list (0 is Tôi). */
const spend = (g: Group, amount: number, payer: number) =>
  createGroupExpenseRepository(db()).createGroupExpense({
    groupId: g.id,
    amount,
    payerMemberId: g.members[payer].id,
    splitMode: "equal",
    shares: g.members.map((m) => ({ memberId: m.id })),
    occurredAt: "2026-08-02T03:00:00Z",
  });

/** The groups of the board: one owes me, one I owe, one finished and settled, one still empty. */
async function seedBoard() {
  const phuQuoc = await create({ name: "Phú Quốc", icon: "sea", end_date: "2020-08-10", members: ["An"] });
  await spend(phuQuoc, 200_000, 0);
  await createSettlementRepository(db()).markPaid(phuQuoc.id, phuQuoc.members[1].id, 100_000);
  const empty = await create({ name: "Nhà trọ", icon: "home", members: ["Lan"] });
  const lunch = await create({ name: "Ăn trưa", icon: "food", members: ["Hà"] });
  await spend(lunch, 170_000, 1);
  const daLat = await create({ name: "Đà Lạt", icon: "sea", members: ["Bình", "Chi"] });
  await spend(daLat, 900_000, 0);
  return { phuQuoc, empty, lunch, daLat };
}
async function open(scheme: ThemeScheme = "light") {
  useThemeStore.setState({ preference: scheme, hydrated: true });
  await renderRouter("./app", { initialUrl: "/groups" });
  await screen.findByTestId("groups-receivable", {}, { timeout: 5000 });
}
const style = (id: string) => StyleSheet.flatten(screen.getByTestId(id).props.style);

describe("Nhóm page (#688)", () => {
  it("AC1: shows both totals with the people and the groups behind them", async () => {
    await seedBoard();
    await open();
    expect(screen.getByTestId("groups-receivable-amount")).toHaveTextContent("600.000đ");
    expect(screen.getByTestId("groups-receivable-names")).toHaveTextContent("Bình và Chi");
    expect(screen.getByTestId("groups-payable-amount")).toHaveTextContent("85.000đ");
    expect(screen.getByTestId("groups-payable-names")).toHaveTextContent("Ăn trưa");
  });

  it("AC2: lists running groups above finished ones and hides an empty section", async () => {
    const { phuQuoc, daLat } = await seedBoard();
    await open();
    const ids = screen
      .getAllByTestId(/^(groups-active|groups-ended|group-card-.*)$/)
      .map((n) => n.props.testID as string);
    expect(ids[0]).toBe("groups-active");
    expect(ids[1]).toBe(`group-card-${daLat.id}`);
    expect(ids.slice(-2)).toEqual(["groups-ended", `group-card-${phuQuoc.id}`]);
    expect(screen.getByText("Đang diễn ra")).toBeTruthy();
    expect(screen.getByText("Đã kết thúc")).toBeTruthy();
  });

  it("AC2: no finished group, no Đã kết thúc heading", async () => {
    await create({ name: "Đà Lạt", members: ["An"] });
    await open();
    expect(screen.getByText("Đang diễn ra")).toBeTruthy();
    expect(screen.queryByText("Đã kết thúc")).toBeNull();
    expect(screen.getByTestId("groups-receivable-names")).toHaveTextContent(vi.groups.nobodyOwes);
    expect(screen.getByTestId("groups-payable-names")).toHaveTextContent(vi.groups.nothingToPay);
  });

  it("AC3: each running group says what is still open", async () => {
    const { daLat, lunch, empty } = await seedBoard();
    await spend(daLat, 1_500_000, 1); // Bình pays: I now owe Bình 700.000, Chi owes me 800.000
    await open();
    expect(screen.getByTestId(`group-receivable-${daLat.id}`)).toHaveTextContent("Còn được nhận 800.000đ");
    expect(screen.getByTestId(`group-payable-${daLat.id}`)).toHaveTextContent("Cần trả 700.000đ");
    expect(within(screen.getByTestId(`group-card-${daLat.id}`)).getByText("2.400.000đ")).toBeTruthy();
    expect(screen.getByTestId(`group-payable-${lunch.id}`)).toHaveTextContent("Cần trả 85.000đ");
    expect(screen.queryByTestId(`group-receivable-${lunch.id}`)).toBeNull();
    for (const key of ["receivable", "payable", "settled"]) {
      expect(screen.queryByTestId(`group-${key}-${empty.id}`)).toBeNull();
    }
    expect(screen.getByTestId(`group-card-${lunch.id}`).props.accessibilityLabel).toContain("Cần trả 85.000đ");
  });

  it("AC3, AC7: a recorded payment settles the card and lowers the total", async () => {
    const { lunch } = await seedBoard();
    await open();
    await createSettlementRepository(db()).markPaid(lunch.id, lunch.members[1].id, 85_000);
    await act(async () => useExpenseChanges.setState((s) => ({ version: s.version + 1 })));
    expect(await screen.findByTestId(`group-settled-${lunch.id}`)).toHaveTextContent("Đã quyết toán xong");
    expect(screen.getByTestId("groups-payable-amount")).toHaveTextContent("0đ");
  });

  it("AC4: a finished group shows its total and whether it is settled", async () => {
    const { phuQuoc } = await seedBoard();
    const hue = await create({ name: "Huế", end_date: "2020-05-01", members: ["An"] });
    await spend(hue, 300_000, 0);
    await open();
    expect(screen.getByTestId(`group-ended-${phuQuoc.id}`)).toHaveTextContent("200.000đ · đã quyết toán xong");
    expect(screen.getByTestId(`group-ended-${hue.id}`)).toHaveTextContent("300.000đ · còn được nhận 150.000đ");
    expect(screen.getByTestId("groups-receivable-amount")).toHaveTextContent("750.000đ");
  });

  it.each<ThemeScheme>(["light", "dark"])("AC5: uses the theme tokens in the %s theme", async (scheme) => {
    const { colors, pastels } = tokensFor(scheme);
    const { daLat, lunch, phuQuoc } = await seedBoard();
    await open(scheme);
    const glyph = (id: string) => within(screen.getByTestId(`group-tile-${id}`)).getByTestId("glyph").props.color;

    expect(style(`group-card-${daLat.id}`).backgroundColor).toBe(pastels.blue.bg);
    expect(style(`group-card-${lunch.id}`).backgroundColor).toBe(pastels.orange.bg);
    expect(style(`group-tile-${daLat.id}`).backgroundColor).toBe(colors.surface);
    expect(glyph(daLat.id)).toBe(pastels.blue.fg);
    expect(style(`group-receivable-${daLat.id}`).color).toBe(colors.primary);
    expect(style(`group-payable-${lunch.id}`).color).toBe(colors.danger);

    expect(style("groups-payable").backgroundColor).toBe(pastels.orange.bg);
    expect(style("groups-payable-amount").color).toBe(pastels.orange.fg);
    expect(style("groups-receivable-amount").color).toBe(colors.onPrimary);
    expect(style("groups-active").color).toBe(colors.textMuted);

    expect(style(`group-card-${phuQuoc.id}`).backgroundColor).toBe(colors.surface);
    expect(style(`group-tile-${phuQuoc.id}`).backgroundColor).toBe(colors.divider);
    expect(glyph(phuQuoc.id)).toBe(colors.textMuted);
  });

  it("AC5: shows six avatars and counts the rest", async () => {
    const g = await create({ name: "Lớp", members: ["A", "B", "C", "D", "E", "F", "G"] });
    await open();
    expect(within(screen.getByTestId(`group-card-${g.id}`)).getByText("+2")).toBeTruthy();
  });

  it("AC7: no group shows the empty state without totals", async () => {
    await renderRouter("./app", { initialUrl: "/groups" });
    expect(await screen.findByTestId("groups-empty")).toBeTruthy();
    expect(screen.queryByTestId("groups-receivable")).toBeNull();
    expect(screen.queryByTestId("groups-active")).toBeNull();
  });
});

describe("Nhóm page without a group (#696)", () => {
  async function openEmpty(scheme: ThemeScheme = "light") {
    useThemeStore.setState({ preference: scheme, hydrated: true });
    await renderRouter("./app", { initialUrl: "/groups" });
    return screen.findByTestId("groups-empty", {}, { timeout: 5000 });
  }

  it("AC1, AC2: explains groups and opens Tạo nhóm", async () => {
    const card = await openEmpty();
    expect(within(card).getByText("Tạo nhóm đầu tiên")).toBeTruthy();
    expect(within(card).getByTestId("groups-empty-hint")).toHaveTextContent(
      "Đi chơi, ăn trưa, ở trọ chung… Ghi ai đã chi, app tự chia và tạo QR để thu tiền về cho bạn.",
    );
    await fireEvent.press(screen.getByTestId("group-empty-create"));
    await screen.findByTestId("screen-group-edit");
  });

  it("AC3: the header button follows whether a group exists", async () => {
    await openEmpty();
    expect(screen.queryByTestId("group-create")).toBeNull();
    const reload = () => act(async () => useExpenseChanges.getState().bump());
    const g = await create({ name: "Đà Lạt", members: ["An"] });
    await reload();
    expect(await screen.findByTestId("group-create")).toBeTruthy();
    expect(screen.queryByTestId("groups-empty")).toBeNull();
    await createGroupRepository(db()).deleteGroup(g.id);
    await reload();
    expect(await screen.findByTestId("groups-empty")).toBeTruthy();
    expect(screen.queryByTestId("group-create")).toBeNull();
  });

  it.each<ThemeScheme>(["light", "dark"])("AC4: uses the theme tokens in the %s theme", async (scheme) => {
    const { colors } = tokensFor(scheme);
    await openEmpty(scheme);
    expect(style("groups-empty").backgroundColor).toBe(colors.surface);
    expect(style("groups-empty-icon").backgroundColor).toBe(colors.primarySoft);
    expect(style("groups-empty-title").color).toBe(colors.text);
    expect(style("groups-empty-hint").color).toBe(colors.textMuted);
  });
});
