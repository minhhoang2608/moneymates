import { fireEvent, screen, waitFor } from "@testing-library/react-native";

import { AddExpenseSheet } from "../AddExpenseSheet";
import { createGroupExpenseRepository, createGroupRepository } from "@/db/repositories";
import { expenseShares, transactions } from "@/db/schema";
import type { AnyDb } from "@/db/seed";
import { parsePrice } from "@/lib/bill/itemSplit";
import { currencyOf } from "@/lib/currency";
import { useAddExpenseDraft } from "@/stores/addExpenseDraft";
import { catId, setup } from "@/testing/repoTestUtils";

jest.mock("@/theme/ThemeProvider", () => ({ useTheme: () => require("@/theme/tokens").tokensFor("light") }));
jest.mock("@/api/features", () => ({
  useAiAvailable: () => ({ available: false }),
  useRefreshFeatures: () => jest.fn(),
  useCheckingFeatures: () => false,
}));
jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));
jest.setTimeout(20000);

beforeEach(() => useAddExpenseDraft.getState().reset());

const press = (k: string) => fireEvent.press(screen.getByTestId(`pad-key-${k}`));

async function mountUsd(expenseId?: (db: AnyDb, g: { id: string; members: { id: string }[] }) => Promise<string>) {
  const ref: { id?: string } = {};
  const s = setup(() => <AddExpenseSheet onClose={jest.fn()} expenseId={ref.id} />);
  const db = s.db as unknown as AnyDb;
  const g = await createGroupRepository(db).createGroup({ name: "New York", currency: "USD", members: ["An", "Bình"] });
  if (expenseId) ref.id = await expenseId(db, g);
  await s.mount();
  await screen.findByTestId("add-expense-sheet");
  if (!expenseId) await waitFor(() => expect(screen.getAllByTestId(/^payer-/).length).toBeGreaterThan(1));
  return { ...s, db, g };
}

describe("AddExpenseSheet in a USD group (#874)", () => {
  it("AC1: pad 1,2,comma,5,0 then save stores 1250 USD", async () => {
    const { db } = await mountUsd();
    await fireEvent(screen.getByTestId("amount-input"), "focus");
    for (const k of ["1", "2", "comma", "5", "0"]) await press(k);
    expect(screen.getByTestId("amount-pad-value")).toHaveTextContent("12,50 USD");
    await fireEvent.press(screen.getByTestId("amount-continue"));
    expect(screen.getByTestId("amount-input").props.value).toBe("12,50");
    expect(screen.getByTestId("split-summary")).toHaveTextContent("Đều 3 người · 4,17 USD");
    await fireEvent.press(screen.getByTestId("save-button"));
    await waitFor(async () => expect(await db.select().from(transactions)).toHaveLength(1));
    const row = (await db.select().from(transactions))[0];
    expect([row.amount, row.currency]).toEqual([1250, "USD"]);
    const shares = (await db.select().from(expenseShares)).map((r) => r.amount).sort();
    expect(shares).toEqual([416, 417, 417]);
  });

  it("AC4: a by-amount split in USD keeps Xong disabled while short and enables it when it adds up", async () => {
    await mountUsd();
    await fireEvent.changeText(screen.getByTestId("amount-input"), "10,00");
    await fireEvent.press(screen.getByTestId("split-row"));
    await fireEvent.press(await screen.findByTestId("split-mode-amount"));
    const [a, b, c] = screen.getAllByTestId(/^split-amount-/);
    await fireEvent.changeText(a, "3,00");
    await fireEvent.changeText(b, "3,00");
    await fireEvent.changeText(c, "3,00");
    expect(screen.getByTestId("split-sheet-problem")).toBeTruthy();
    expect(screen.getByTestId("split-sheet-done")).toBeDisabled();
    await fireEvent.changeText(c, "4,00");
    await waitFor(() => expect(screen.queryByTestId("split-sheet-problem")).toBeNull());
    expect(screen.getByTestId("split-sheet-done")).toBeEnabled();
  });

  it("edit round-trip: a stored 1250 USD expense reopens as 12,50", async () => {
    await mountUsd(async (db, g) => {
      const ids = g.members.map((m) => m.id);
      const t = await createGroupExpenseRepository(db).createGroupExpense({
        groupId: g.id,
        amount: 1250,
        payerMemberId: ids[0],
        splitMode: "equal",
        shares: ids.map((memberId) => ({ memberId })),
        occurredAt: "2026-11-20T08:00:00Z",
        categoryId: catId("Ăn uống", "expense"),
      });
      return t.id;
    });
    await waitFor(() => expect(screen.getByTestId("amount-input").props.value).toBe("12,50"));
  });

  it("by-item prices parse in the group currency", () => {
    expect(parsePrice("3,50", currencyOf("USD"))).toBe(350);
    expect(parsePrice("350", currencyOf("JPY"))).toBe(350);
  });
});

describe("Split sheet in a USD group with a rate (#878)", () => {
  it("AC1/AC2: member shares show ≈ VND, the banner shows the rate once", async () => {
    const s = setup(() => <AddExpenseSheet onClose={jest.fn()} />);
    const db = s.db as unknown as AnyDb;
    const g = await createGroupRepository(db).createGroup({
      name: "New York",
      currency: "USD",
      members: ["An"],
      exchange_rate: 260_000_000,
    });
    await s.mount();
    await screen.findByTestId("add-expense-sheet");
    await waitFor(() => expect(screen.getAllByTestId(/^payer-/).length).toBeGreaterThan(1));
    await fireEvent(screen.getByTestId("amount-input"), "focus");
    for (const k of ["3", "5", "comma", "5", "0"]) await press(k);
    await fireEvent.press(screen.getByTestId("amount-continue"));
    await fireEvent.press(screen.getByTestId("split-row"));
    await screen.findByTestId("split-sheet");
    const id = g.members[0].id;
    expect(screen.getByTestId(`split-share-${id}-vnd`).props.children).toBe("≈ 461.500đ");
    expect(screen.getByTestId("split-sheet-total-vnd").props.children).toBe("≈ 923.000đ");
    expect(screen.getAllByText("1 USD = 26.000đ")).toHaveLength(1);
  });
});
