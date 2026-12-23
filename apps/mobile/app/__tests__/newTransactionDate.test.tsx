import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";

import NewTransactionScreen from "../transaction/new";
import { createGroupRepository } from "@/db/repositories";
import { transactions } from "@/db/schema";
import type { AnyDb } from "@/db/seed";
import { formatTxnDateLabel } from "@/lib/transaction/form";
import { useAddExpenseDraft } from "@/stores/addExpenseDraft";
import { setup } from "@/testing/repoTestUtils";

const mockBack = jest.fn();
let mockParams: Record<string, string> = {};
jest.mock("@/theme/ThemeProvider", () => ({ useTheme: () => require("@/theme/tokens").tokensFor("light") }));
jest.mock("expo-router", () => ({
  useRouter: () => ({ back: mockBack, replace: jest.fn(), push: jest.fn() }),
  useLocalSearchParams: () => mockParams,
}));
jest.setTimeout(20000);

beforeEach(() => mockBack.mockClear());

async function open(params: Record<string, string>) {
  mockParams = params;
  const s = setup(() => <NewTransactionScreen />);
  await createGroupRepository(s.db as unknown as AnyDb).createGroup({ name: "Nhóm test", members: ["An"] });
  await s.mount();
  await screen.findByTestId("payer-picker");
  await waitFor(() => expect(screen.getAllByTestId(/^payer-/).length).toBeGreaterThan(1));
  await fireEvent.changeText(screen.getByTestId("amount-input"), "50k");
  return s;
}

const day = (d: Date) => [d.getFullYear(), d.getMonth() + 1, d.getDate()];

describe("the date of a manual expense", () => {
  it("AC1/AC3: a day picked on Home is shown and saved, also for the next expense", async () => {
    const { db } = await open({ date: "2025-03-10" });
    expect(screen.getByTestId("datetime-row")).toHaveTextContent(/10\/0?3/);
    await fireEvent.press(screen.getByTestId("save-another-button"));
    await waitFor(() => expect(screen.getByTestId("amount-input").props.value).toBe(""));
    await fireEvent.changeText(screen.getByTestId("amount-input"), "20k");
    await fireEvent.press(screen.getByTestId("save-button"));
    await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
    const rows = await db.select().from(transactions);
    expect(rows.map((r) => day(new Date(r.occurred_at)))).toEqual([
      [2025, 3, 10],
      [2025, 3, 10],
    ]);
  });

  it.each([{}, { date: "2025-02-31" }, { date: "abc" }])("AC2: %j starts at the current time", async (params) => {
    const before = Date.now();
    const { db } = await open(params as Record<string, string>);
    expect(screen.getByTestId("datetime-row")).toHaveTextContent(
      new RegExp(formatTxnDateLabel(new Date(), new Date()).split(/[ ,]/)[0]),
    );
    await fireEvent.press(screen.getByTestId("save-button"));
    await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
    const saved = new Date((await db.select().from(transactions))[0].occurred_at).getTime();
    expect(saved).toBeGreaterThanOrEqual(before - 1000);
    expect(saved).toBeLessThanOrEqual(Date.now());
  });

  it("AC3: a time chosen by hand wins over the picked day", async () => {
    const { db } = await open({ date: "2025-03-10" });
    await act(async () => useAddExpenseDraft.getState().setField("occurredAt", new Date(2025, 4, 6, 9, 30)));
    await fireEvent.press(screen.getByTestId("save-button"));
    await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
    expect(day(new Date((await db.select().from(transactions))[0].occurred_at))).toEqual([2025, 5, 6]);
  });
});
