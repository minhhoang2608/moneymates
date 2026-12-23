import { fireEvent, render, screen } from "@testing-library/react-native";

import type { TransactionWithReceiptFlag } from "@/db/repositories/transactionRepository";

import { DaySheet } from "../DaySheet";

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

async function setup(rows: TransactionWithReceiptFlag[], loaded = true) {
  const p = {
    onChangeDate: jest.fn(),
    onClose: jest.fn(),
    onOpenExpense: jest.fn(),
    onOpenHistory: jest.fn(),
    onAdd: jest.fn(),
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
      {...p}
    />,
  );
  return p;
}

describe("DaySheet (#547)", () => {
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
});
