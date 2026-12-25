import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import { RepositoriesProvider } from "@/db/RepositoriesProvider";
import { createCategoryRepository, createGroupExpenseRepository, createGroupRepository } from "@/db/repositories";
import type { AnyDb } from "@/db/seed";
import { openTestDb } from "@/db/testing/testDb";
import { useReceiptSheet } from "@/stores/receiptSheet";

import { ReceiptSheet } from "../ReceiptSheet";

jest.mock("@/db/client", () => ({ db: {} }));
jest.mock("expo-router", () => ({ router: { push: jest.fn() }, useRouter: () => ({ push: jest.fn() }) }));
jest.mock("@/theme/ThemeProvider", () => ({ useTheme: () => require("@/theme/tokens").tokensFor("light") }));

async function open(group: { currency?: string; exchange_rate?: number }) {
  const db = openTestDb().db as unknown as AnyDb;
  const groups = createGroupRepository(db);
  const g = await groups.createGroup({ name: "New York", members: ["An"], ...group });
  const food = (await createCategoryRepository(db).listByKind("expense"))[0];
  useReceiptSheet.setState({
    current: {
      draft: {
        source: "receipt",
        uri: "file:///r.jpg",
        amount: 260_000,
        recipient: "QUAN",
        note: "pho",
        categoryId: food.id,
        occurredAt: "2026-12-24T05:03:00.000Z",
      },
      parsed: {
        amount: 260_000,
        recipient: "QUAN",
        accountNumber: null,
        bankName: null,
        message: "pho",
        paidAt: "2026-12-24T05:03:00.000Z",
        transactionId: null,
      },
      issuer: null,
    },
  });
  await render(
    <RepositoriesProvider db={db}>
      <ReceiptSheet />
    </RepositoriesProvider>,
  );
  await waitFor(() => expect(screen.getByTestId("receipt-target-caption")).toHaveTextContent(/chia đều 2/));
  return { g, groups, expenses: createGroupExpenseRepository(db) };
}

afterEach(() => act(async () => useReceiptSheet.setState({ current: null })));

describe("ReceiptSheet in a foreign-currency group (#907)", () => {
  it("asks for the rate, locks save until it is typed, then saves converted", async () => {
    const { g, groups, expenses } = await open({ currency: "USD" });
    expect(screen.getByTestId("receipt-rate-input")).toBeTruthy();
    expect(screen.getByTestId("receipt-save")).toBeDisabled();
    await fireEvent.changeText(screen.getByTestId("receipt-rate-input"), "26.000");
    await waitFor(() => expect(screen.getByTestId("receipt-save")).toBeEnabled());
    await fireEvent.press(screen.getByTestId("receipt-save"));
    await waitFor(() => expect(useReceiptSheet.getState().current).toBeNull());
    expect((await groups.getGroup(g.id)).exchange_rate).toBe(260_000_000);
    const list = await expenses.listGroupExpenses(g.id);
    expect(list[0]).toMatchObject({ amount: 1000, currency: "USD" });
  });

  it("shows no field when the group already has a rate", async () => {
    await open({ currency: "USD", exchange_rate: 260_000_000 });
    expect(screen.queryByTestId("receipt-rate-input")).toBeNull();
    expect(screen.getByTestId("receipt-save")).toBeEnabled();
  });

  it("shows no field for a VND group", async () => {
    await open({});
    expect(screen.queryByTestId("receipt-rate-input")).toBeNull();
    expect(screen.getByTestId("receipt-save")).toBeEnabled();
  });
});
