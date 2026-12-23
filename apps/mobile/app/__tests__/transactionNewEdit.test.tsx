import { render, screen, waitFor } from "@testing-library/react-native";

import NewTransactionScreen from "../transaction/new";
import { RepositoriesProvider } from "@/db/RepositoriesProvider";
import { createGroupExpenseRepository, createGroupRepository, createTransactionRepository } from "@/db/repositories";
import type { AnyDb } from "@/db/seed";
import { openTestDb } from "@/db/testing/testDb";
import { catId } from "@/testing/repoTestUtils";

const mockForm = jest.fn((_props: unknown) => null);
const mockSheet = jest.fn((_props: unknown) => null);
let mockParams: Record<string, string> = {};
jest.mock("@/components/transaction/TransactionForm", () => ({ TransactionForm: (p: unknown) => mockForm(p) }));
jest.mock("@/components/addExpense/AddExpenseSheet", () => ({ AddExpenseSheet: (p: unknown) => mockSheet(p) }));
jest.mock("expo-router", () => ({
  useRouter: () => ({ back: jest.fn() }),
  useLocalSearchParams: () => mockParams,
}));

beforeEach(() => {
  mockForm.mockClear();
  mockSheet.mockClear();
});

describe("transaction/new edit routing", () => {
  it("a group expense opens the shared sheet in edit mode", async () => {
    const { db } = openTestDb();
    const adb = db as unknown as AnyDb;
    const g = await createGroupRepository(adb).createGroup({ name: "N", members: ["An"] });
    const group = await createGroupRepository(adb).getGroup(g.id);
    const row = await createGroupExpenseRepository(adb).createGroupExpense({
      groupId: g.id,
      amount: 100_000,
      payerMemberId: group.members[0].id,
      splitMode: "equal",
      shares: group.members.map((m) => ({ memberId: m.id })),
      occurredAt: "2026-11-05T03:00:00Z",
    });
    mockParams = { transactionId: row.id };
    await render(
      <RepositoriesProvider db={db}>
        <NewTransactionScreen />
      </RepositoriesProvider>,
    );
    await waitFor(() => expect(mockSheet).toHaveBeenCalled());
    expect(mockSheet.mock.calls[0][0]).toMatchObject({ expenseId: row.id });
    expect(mockForm).not.toHaveBeenCalled();
  });

  it("a legacy personal row keeps the old form", async () => {
    const { db } = openTestDb();
    const row = await createTransactionRepository(db).create({
      type: "expense",
      amount: 70_000,
      category_id: catId("Ăn uống"),
      occurred_at: "2025-11-05T03:00:00Z",
    });
    mockParams = { transactionId: row.id };
    await render(
      <RepositoriesProvider db={db}>
        <NewTransactionScreen />
      </RepositoriesProvider>,
    );
    await waitFor(() => expect(mockForm).toHaveBeenCalled());
    expect(mockForm.mock.calls[0][0]).toMatchObject({ transactionId: row.id });
    expect(mockSheet).not.toHaveBeenCalled();
    void screen;
  });
});
