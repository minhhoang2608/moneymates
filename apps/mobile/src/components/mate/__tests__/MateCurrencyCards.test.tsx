import { render, screen, waitFor } from "@testing-library/react-native";

import { RepositoriesProvider } from "@/db/RepositoriesProvider";
import {
  createCategoryRepository,
  createGroupExpenseRepository,
  createGroupRepository,
  createTransactionRepository,
} from "@/db/repositories";
import type { AnyDb } from "@/db/seed";
import { openTestDb } from "@/db/testing/testDb";
import { loadMateCard } from "@/lib/mate";
import { tokensFor } from "@/theme/tokens";

import { MateAnswerCard } from "../MateAnswerCard";
import { MateExpenseCard } from "../MateExpenseCard";

let mockScheme: "light" | "dark" = "light";
jest.mock("@/theme/ThemeProvider", () => ({ useTheme: () => require("@/theme/tokens").tokensFor(mockScheme) }));

describe.each(["light", "dark"] as const)("#902 Mate cards in a JPY group (%s)", (scheme) => {
  beforeEach(() => {
    mockScheme = scheme;
  });

  it("the expense card shows 1.500 JPY in the theme text colour", async () => {
    const { db } = openTestDb();
    const groups = createGroupRepository(db as unknown as AnyDb);
    const g = await groups.getGroup((await groups.createGroup({ name: "Tokyo", currency: "JPY", members: ["An"] })).id);
    const me = g.members.find((m) => m.isMe)!;
    const row = await createGroupExpenseRepository(db as unknown as AnyDb).createGroupExpense({
      groupId: g.id,
      amount: 1500,
      payerMemberId: me.id,
      splitMode: "equal",
      shares: g.members.map((m) => ({ memberId: m.id })),
      occurredAt: new Date().toISOString(),
      note: "Ramen",
      source: "manual",
    });
    const card = (await loadMateCard(
      {
        transactions: createTransactionRepository(db as unknown as AnyDb),
        groups,
        groupExpenses: createGroupExpenseRepository(db as unknown as AnyDb),
        categories: createCategoryRepository(db as unknown as AnyDb),
      },
      row.id,
    ))!;
    expect(card.currency).toMatchObject({ code: "JPY" });
    await render(
      <RepositoriesProvider db={db}>
        <MateExpenseCard card={card} onFix={jest.fn()} />
      </RepositoriesProvider>,
    );
    await waitFor(() => expect(screen.getByTestId("mate-card-amount")).toHaveTextContent("1.500 JPY"));
    expect(screen.getByTestId("mate-card-amount")).toHaveStyle({ color: tokensFor(scheme).colors.text });
  });

  it("the answer card shows total and rows in the group currency", async () => {
    await render(
      <MateAnswerCard
        answer={{
          title: "Tokyo",
          total: 4500,
          currency: { code: "JPY", minorDigits: 0 },
          rows: [{ label: "Ăn uống", amount: 4500 }],
        }}
        onOpenSummary={jest.fn()}
      />,
    );
    expect(screen.getByTestId("mate-answer-total")).toHaveTextContent("4.500 JPY");
    expect(screen.getByTestId("mate-answer-row-0")).toHaveTextContent(/4\.500 JPY/);
  });
});
