import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { Text } from "react-native";

import { type DeletableExpense, useExpenseDelete } from "@/components/expense/useExpenseDelete";

jest.mock("@/theme/ThemeProvider", () => ({ useTheme: () => require("@/theme/tokens").tokensFor("light") }));
jest.mock("@/lib/motion/useReduceMotion", () => ({ useReduceMotion: jest.fn(() => true) }));
jest.mock("@/e2e/isE2E", () => ({ isE2E: jest.fn(() => false) }));

const mockSoftDelete = jest.fn().mockResolvedValue(undefined);
jest.mock("@/db/RepositoriesProvider", () => ({
  useRepositories: () => ({
    transactions: { softDelete: mockSoftDelete, restore: jest.fn(), getById: jest.fn() },
    groups: {},
    groupExpenses: {},
    settlements: {},
  }),
}));

const row: DeletableExpense = { id: "e1", group_id: null, title: "Cà phê", amount: 45000 };
const onDeleted = jest.fn();

function Screen() {
  const { request, popup } = useExpenseDelete({ onDeleted });
  return (
    <>
      <Text testID="ask" onPress={() => void request(row)}>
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
    expect(onDeleted).not.toHaveBeenCalled();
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
});
