import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { Dimensions, StyleSheet } from "react-native";

import type { MemberExpense } from "@/db/repositories";
import { vi } from "@/i18n/vi";

import { MemberExpensesSheet, memberSheetMaxHeight } from "../MemberExpensesSheet";

let mockScheme: "light" | "dark" = "light";
jest.mock("@/theme/ThemeProvider", () => ({ useTheme: () => require("@/theme/tokens").tokensFor(mockScheme) }));
jest.mock("@/components/AnimatedSheet", () => ({
  AnimatedSheet: ({ children }: { children: React.ReactNode }) => children,
}));

const t = vi.groupSummary;

function expense(i: number, over: Record<string, unknown> = {}): MemberExpense {
  return {
    paidByMe: true,
    myShare: 50000,
    transaction: {
      id: `x${i}`,
      note: `Bữa ${i}`,
      category_id: "c",
      currency: "VND",
      amount: 100000,
      occurred_at: "2026-03-05T10:00:00.000Z",
      ...over,
    },
  } as unknown as MemberExpense;
}

async function renderSheet(expenses: MemberExpense[], rateX10000?: number) {
  return await render(
    <MemberExpensesSheet
      visible
      name="An"
      expenses={expenses}
      categoryNames={new Map()}
      rateX10000={rateX10000}
      onClose={jest.fn()}
    />,
  );
}

const sheetStyle = () => StyleSheet.flatten(screen.getByTestId("member-expenses-sheet").props.style);

describe("MemberExpensesSheet height rule", () => {
  beforeEach(() => {
    mockScheme = "light";
  });

  it("caps at 70% of the window height", async () => {
    expect(memberSheetMaxHeight(891)).toBe(624);
    expect(memberSheetMaxHeight(1000)).toBe(700);
  });

  it("uses a numeric maxHeight, never a percentage, and no fixed height", async () => {
    await renderSheet([expense(1)]);
    const style = sheetStyle();
    expect(style.maxHeight).toBe(Math.round(Dimensions.get("window").height * 0.7));
    expect(typeof style.maxHeight).toBe("number");
    expect(style.height).toBeUndefined();
    expect(style.flex).toBeUndefined();
  });

  it("shows every line of one VND expense", async () => {
    await renderSheet([expense(1)]);
    expect(screen.getByText("Bữa 1")).toBeTruthy();
    expect(screen.getByText(/05\/03\/2026/)).toBeTruthy();
    expect(screen.getByText(new RegExp(t.paidBy))).toBeTruthy();
    expect(screen.getByTestId("member-expense-amount-x1")).toBeTruthy();
  });

  it("shows the ≈ VND line and the caption for a USD expense", async () => {
    await renderSheet([expense(1, { currency: "USD", amount: 1000 })], 250000000);
    expect(screen.getByTestId("member-expense-amount-x1")).toBeTruthy();
    expect(screen.getByTestId("member-expense-amount-x1-vnd")).toBeTruthy();
    expect(screen.getByTestId("member-expenses-caption")).toBeTruthy();
  });

  it("keeps the cap with 30 expenses and reaches the last row", async () => {
    await renderSheet(Array.from({ length: 30 }, (_, i) => expense(i)));
    expect(sheetStyle().maxHeight).toBe(Math.round(Dimensions.get("window").height * 0.7));
    const list = screen.getByTestId("member-expenses-list");
    const flat = StyleSheet.flatten(list.props.style);
    expect(flat?.height).toBeUndefined();
    expect(flat?.flex).toBeUndefined();
    const layout = { nativeEvent: { layout: { x: 0, y: 0, width: 400, height: 600 } } };
    await act(async () => {
      fireEvent(list, "layout", layout);
      fireEvent(list, "contentSizeChange", 400, 5600);
      fireEvent.scroll(list, {
        nativeEvent: {
          contentOffset: { y: 5000, x: 0 },
          contentSize: { height: 5600, width: 400 },
          layoutMeasurement: { height: 600, width: 400 },
        },
      });
    });
    expect(await screen.findByTestId("member-expense-x29")).toBeTruthy();
  });

  it("has the same numeric cap and no gap styles in dark mode", async () => {
    mockScheme = "dark";
    await renderSheet([expense(1)]);
    const style = sheetStyle();
    expect(typeof style.maxHeight).toBe("number");
    expect(style.height).toBeUndefined();
  });
});
