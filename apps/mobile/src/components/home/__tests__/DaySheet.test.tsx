import { Dimensions, StyleSheet } from "react-native";
import { fireEvent, render, screen } from "@testing-library/react-native";

import type { TransactionWithReceiptFlag } from "@/db/repositories/transactionRepository";

import { DaySheet, daySheetMaxHeight } from "../DaySheet";

jest.mock("react-native-svg", () => {
  const React = require("react");
  const { View } = require("react-native");
  const box = ({ children }: { children?: React.ReactNode }) => <View>{children}</View>;
  return { __esModule: true, default: box, Defs: box, LinearGradient: box, Rect: box, Stop: box, Path: box };
});
jest.mock("@/theme/ThemeProvider", () => ({ useTheme: () => require("@/theme/tokens").tokensFor("light") }));

const row = (id: string, amount: number, my_share: number, note: string) =>
  ({
    id,
    amount,
    my_share,
    note,
    category_id: "c1",
    group_id: "g1",
    paid_by_member_id: id === "a" ? "m1" : "m2",
    hasReceipt: false,
  }) as unknown as TransactionWithReceiptFlag;

async function setup(
  rows: TransactionWithReceiptFlag[],
  loaded = true,
  fx?: Map<string, { name: string; currency: string; rate: number | null }>,
) {
  const p = {
    onChangeDate: jest.fn(),
    onClose: jest.fn(),
    onOpenExpense: jest.fn(),
    onOpenHistory: jest.fn(),
    onAdd: jest.fn(),
    onAddRate: jest.fn(),
  };
  await render(
    <DaySheet
      date="2026-12-31"
      rows={rows}
      loaded={loaded}
      groupNames={{ g1: "Đà Lạt" }}
      categoryNames={{ c1: "Ăn uống" }}
      categoryTiles={{ c1: { icon: "ĂU", color: "#0E7C66" } }}
      payers={{ m1: "An", m2: "Tôi" }}
      groupFx={fx}
      {...p}
    />,
  );
  return p;
}

describe("DaySheet (#547)", () => {
  it("shows the summary amount bold in the primary colour (#777)", async () => {
    await setup([row("a", 200000, 100000, "Bún bò"), row("b", 300000, 150000, "Cà phê")]);
    const { tokensFor } = require("@/theme/tokens");
    const { fontFamily } = require("@/theme");
    const light = tokensFor("light").colors;
    const summary = screen.getByTestId("day-sheet-summary");
    expect(summary).toHaveTextContent("Phần bạn 250.000đ · 2 khoản");
    expect(StyleSheet.flatten(summary.props.style)).toMatchObject({ fontSize: 13, color: light.textMuted });
    const amount = screen.getByTestId("day-sheet-summary-amount");
    expect(amount).toHaveTextContent("250.000đ");
    expect(StyleSheet.flatten(amount.props.style)).toMatchObject({ fontFamily: fontFamily.bold, color: light.primary });
  });

  it("lists rows with summary and moves by one day", async () => {
    const p = await setup([row("a", 200000, 100000, "Bún bò"), row("b", 300000, 150000, "Cà phê")]);
    expect(screen.getByTestId("day-sheet-summary")).toHaveTextContent("Phần bạn 250.000đ · 2 khoản");
    expect(screen.getByTestId("day-sheet-row-a")).toHaveTextContent(/phần bạn 100.000đ/);
    expect(screen.getByTestId("day-sheet-sub-a")).toHaveTextContent("Đà Lạt · An trả");
    expect(screen.getByTestId("day-sheet-sub-b")).toHaveTextContent("Đà Lạt · Tôi trả");
    expect(screen.getByTestId("day-sheet-tile-a")).toHaveTextContent("ĂU");
    await fireEvent.press(screen.getByTestId("day-sheet-next"));
    expect(p.onChangeDate).toHaveBeenLastCalledWith("2027-01-01");
    await fireEvent.press(screen.getByTestId("day-sheet-prev"));
    expect(p.onChangeDate).toHaveBeenLastCalledWith("2026-12-30");
    await fireEvent.press(screen.getByTestId("day-sheet-row-b"));
    expect(p.onOpenExpense).toHaveBeenCalledWith("b");
    await fireEvent.press(screen.getByTestId("day-sheet-history"));
    expect(p.onOpenHistory).toHaveBeenCalledWith("2026-12-31");
  });

  it("shows the empty state with an add button", async () => {
    const p = await setup([]);
    expect(screen.getByTestId("day-sheet-empty")).toHaveTextContent("Chưa có khoản chi trong ngày này.");
    await fireEvent.press(screen.getByTestId("day-sheet-add"));
    expect(p.onAdd).toHaveBeenCalledWith("2026-12-31");
  });

  it("caps the panel with a pixel height and lets the list grow then shrink (#708)", async () => {
    expect(daySheetMaxHeight(800)).toBe(640);
    expect(daySheetMaxHeight(891)).toBe(713);
    await setup([row("a", 200000, 100000, "Bún bò"), row("b", 300000, 150000, "Cà phê")]);
    const panel = StyleSheet.flatten(screen.getByTestId("day-sheet-panel").props.style);
    expect(panel.maxHeight).toBe(daySheetMaxHeight(Dimensions.get("window").height));
    expect(typeof panel.maxHeight).toBe("number");
    expect(panel.marginBottom).toBeUndefined();
    const list = StyleSheet.flatten(screen.getByTestId("day-sheet-list").props.style);
    expect(list).toMatchObject({ flexGrow: 0, flexShrink: 1 });
  });

  it.each([1, 2, 10])("renders every row and the history button for %i expenses", async (n) => {
    const rows = Array.from({ length: n }, (_, i) => row(`r${i}`, 100000, 50000, `Khoản ${i}`));
    await setup(rows);
    for (const r of rows) expect(screen.getByTestId(`day-sheet-row-${r.id}`)).toBeTruthy();
    expect(screen.getByTestId("day-sheet-history")).toBeTruthy();
  });
});

describe("DaySheet with foreign groups (#897)", () => {
  const usdRow = (id: string, group: string, amount: number, share: number) =>
    ({ ...row(id, amount, share, "Taxi"), group_id: group, currency: "USD" }) as unknown as TransactionWithReceiptFlag;

  it("sums converted shares and shows the original currency with the VND line", async () => {
    const fx = new Map([
      ["g1", { name: "Đà Lạt", currency: "VND", rate: null }],
      ["usd", { name: "Seoul", currency: "USD", rate: 260_000_000 }],
    ]);
    await setup([row("a", 1_000_000, 500_000, "Bún bò"), usdRow("u", "usd", 2000, 1000)], true, fx);
    expect(screen.getByTestId("day-sheet-summary")).toHaveTextContent("Phần bạn 760.000đ · 2 khoản");
    expect(screen.getByText("20,00 USD")).toBeTruthy();
    expect(screen.getByTestId("day-sheet-vnd-u")).toHaveTextContent("≈ 520.000đ");
    expect(screen.getByText("phần bạn 10,00 USD")).toBeTruthy();
    expect(screen.queryByTestId("day-sheet-unconverted-row")).toBeNull();
  });

  it("keeps an unconverted share out of the total and opens Sửa nhóm from the row", async () => {
    const fx = new Map([
      ["g1", { name: "Đà Lạt", currency: "VND", rate: null }],
      ["ny", { name: "New York", currency: "USD", rate: null }],
    ]);
    const p = await setup([row("a", 1_000_000, 500_000, "Bún bò"), usdRow("u", "ny", 24_000, 12_000)], true, fx);
    expect(screen.getByTestId("day-sheet-summary")).toHaveTextContent("Phần bạn 500.000đ · 2 khoản");
    expect(screen.getByText("Chưa quy đổi: 120,00 USD")).toBeTruthy();
    expect(screen.queryByTestId("day-sheet-vnd-u")).toBeNull();
    await fireEvent.press(screen.getByTestId("day-sheet-unconverted-row"));
    expect(p.onAddRate).toHaveBeenCalledWith("ny");
  });
});
