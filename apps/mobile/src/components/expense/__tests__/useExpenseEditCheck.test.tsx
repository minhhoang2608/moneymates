import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { Text } from "react-native";

import { useExpenseEditCheck } from "@/components/expense/useExpenseEditCheck";

jest.mock("@/theme/ThemeProvider", () => ({ useTheme: () => require("@/theme/tokens").tokensFor("light") }));
jest.mock("@/lib/motion/useReduceMotion", () => ({ useReduceMotion: jest.fn(() => true) }));
jest.mock("@/e2e/isE2E", () => ({ isE2E: jest.fn(() => false) }));
jest.mock("@/lib/settlement", () => ({
  ...jest.requireActual("@/lib/settlement"),
  describeEditImpact: () => ({ warnings: [{ memberId: "m1" }] }),
  impactMessage: () => "warn",
}));

let mockCurrency = "VND";
jest.mock("@/db/RepositoriesProvider", () => ({
  useRepositories: () => ({
    groups: { getGroup: async () => ({ name: "G", members: [], currency: mockCurrency }) },
    settlements: { getGroupState: async () => ({ members: [{ id: "m1", name: "An" }] }) },
  }),
}));

function Screen({ amount }: { amount: number }) {
  const { check, popup } = useExpenseEditCheck();
  return (
    <>
      <Text
        testID="go"
        onPress={() =>
          void check({
            id: "e1",
            groupId: "g1",
            title: "X",
            edited: { amount, paidBy: "m1" } as never,
            save: async () => {},
          })
        }
      >
        go
      </Text>
      {popup}
    </>
  );
}

const flush = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 50));
  });

describe("useExpenseEditCheck popup amount (#1022)", () => {
  it.each([
    ["USD", 150000, "1.500,00 USD"],
    ["JPY", 1500, "1.500 JPY"],
    ["VND", 10000, "10.000đ"],
  ])("shows %s in the group currency", async (code, amount, text) => {
    mockCurrency = code;
    await render(<Screen amount={amount} />);
    await fireEvent.press(screen.getByTestId("go"));
    await flush();
    expect(screen.getByText(text)).toBeTruthy();
  });
});
