import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { Text } from "react-native";

import { type DeletableExpense, useExpenseDelete } from "@/components/expense/useExpenseDelete";

jest.mock("@/theme/ThemeProvider", () => ({ useTheme: () => require("@/theme/tokens").tokensFor("light") }));
jest.mock("@/lib/motion/useReduceMotion", () => ({ useReduceMotion: jest.fn(() => true) }));
jest.mock("@/e2e/isE2E", () => ({ isE2E: jest.fn(() => false) }));

const mockGetGroup = jest.fn();
const mockSoftDelete = jest.fn().mockResolvedValue(undefined);
jest.mock("@/db/RepositoriesProvider", () => ({
  useRepositories: () => ({
    transactions: { softDelete: mockSoftDelete, restore: jest.fn(), getById: jest.fn() },
    groups: { getGroup: (...a: unknown[]) => mockGetGroup(...a) },
    groupExpenses: { softDeleteExpense: jest.fn().mockResolvedValue(undefined), restoreExpense: jest.fn() },
    settlements: { getGroupState: jest.fn().mockRejectedValue(new Error("none")) },
  }),
}));

const row: DeletableExpense = { id: "e1", group_id: null, title: "Cà phê", amount: 45000 };
const onDeleted = jest.fn();

let current: DeletableExpense = row;

function Screen() {
  const { request, popup } = useExpenseDelete({ onDeleted });
  return (
    <>
      <Text testID="ask" onPress={() => void request(current)}>
        ask
      </Text>
      {popup}
    </>
  );
}

const flush = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 50));
  });

describe("useExpenseDelete (#760)", () => {
  beforeEach(() => {
    onDeleted.mockClear();
    mockSoftDelete.mockClear();
  });

  it("calls onDeleted only after the popup is hidden, exactly once", async () => {
    await render(<Screen />);
    await fireEvent.press(screen.getByTestId("ask"));
    await fireEvent.press(await screen.findByTestId("expense-delete-popup-confirm"));
    await flush();
    expect(mockSoftDelete).toHaveBeenCalledWith("e1");
    expect(onDeleted).toHaveBeenCalledTimes(1);
    expect(onDeleted).toHaveBeenCalledWith(row);
    await flush();
    expect(onDeleted).toHaveBeenCalledTimes(1);
  });

  it("does not call onDeleted when the user cancels", async () => {
    await render(<Screen />);
    await fireEvent.press(screen.getByTestId("ask"));
    await fireEvent.press(await screen.findByTestId("expense-delete-popup-cancel"));
    await flush();
    expect(mockSoftDelete).not.toHaveBeenCalled();
    expect(onDeleted).not.toHaveBeenCalled();
  });

  describe("popup amount in the group currency", () => {
    const ask = async () => {
      await render(<Screen />);
      await fireEvent.press(screen.getByTestId("ask"));
      await flush();
    };
    const grp = (currency: string) => ({ name: "G", members: [], currency });
    const inGroup = (amount: number, currency?: string): DeletableExpense => ({
      id: "e2",
      group_id: "g1",
      title: "X",
      amount,
      currency,
    });

    it("shows 2-decimal USD", async () => {
      current = inGroup(150000);
      mockGetGroup.mockResolvedValue(grp("USD"));
      await ask();
      expect(screen.getByText("1.500,00 USD")).toBeTruthy();
    });
    it("shows 0-decimal JPY", async () => {
      current = inGroup(1500);
      mockGetGroup.mockResolvedValue(grp("JPY"));
      await ask();
      expect(screen.getByText("1.500 JPY")).toBeTruthy();
    });
    it("keeps VND as before", async () => {
      current = inGroup(10000);
      mockGetGroup.mockResolvedValue(grp("VND"));
      await ask();
      expect(screen.getByText("10.000đ")).toBeTruthy();
    });
    it("falls back to the row currency, then VND, when the group fails", async () => {
      current = inGroup(150000, "USD");
      mockGetGroup.mockRejectedValue(new Error("x"));
      await ask();
      expect(screen.getByText("1.500,00 USD")).toBeTruthy();
    });
  });
});
