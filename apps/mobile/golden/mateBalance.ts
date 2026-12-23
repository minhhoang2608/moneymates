import {
  createCategoryRepository,
  createGroupExpenseRepository,
  createGroupRepository,
  createSettlementRepository,
  createTransactionRepository,
} from "../src/db/repositories";
import type { AnyDb } from "../src/db/seed";
import { openTestDb } from "../src/db/testing/testDb";
import { createMateExpense } from "../src/lib/mate";

type Input = {
  question: string;
  members: { name: string; is_me?: boolean }[];
  expenses: { paid_by: string; amount: number; splits: Record<string, number> }[];
};

/** Saves the case in a fresh database and asks Mate, so the whole path from the question to the card is checked. */
export async function mateBalance(input: Record<string, unknown>): Promise<unknown> {
  const { question, members, expenses } = input as Input;
  const db = openTestDb().db as unknown as AnyDb;
  const repos = {
    transactions: createTransactionRepository(db),
    groups: createGroupRepository(db),
    groupExpenses: createGroupExpenseRepository(db),
    categories: createCategoryRepository(db),
    settlements: createSettlementRepository(db),
  };
  const others = members.filter((m) => !m.is_me).map((m) => m.name);
  const group = await repos.groups.createGroup({ name: "Golden", members: others });
  const meName = members.find((m) => m.is_me)?.name;
  const idOf = (name: string) => {
    const member = group.members.find((m) => (name === meName ? m.isMe : m.displayName === name));
    if (!member) throw new Error(`Unknown member: ${name}`);
    return member.id;
  };
  const now = new Date(2026, 11, 23, 12);
  for (const e of expenses) {
    await repos.groupExpenses.createGroupExpense({
      groupId: group.id,
      amount: e.amount,
      payerMemberId: idOf(e.paid_by),
      splitMode: "amount",
      shares: Object.entries(e.splits).map(([name, amount]) => ({ memberId: idOf(name), amount })),
      occurredAt: now.toISOString(),
    });
  }

  const unexpected = () => {
    throw new Error("A balance question must be answered by the on-device rules");
  };
  const mate = createMateExpense({
    repos,
    now: () => now,
    isOnline: () => true,
    askAi: unexpected,
    currentGroupId: async () => group.id,
    selectGroup: unexpected,
    pickGroup: unexpected,
    createGroup: unexpected,
    openManual: unexpected,
    onSaved: unexpected,
  });
  const [reply] = await mate.submit(question);
  if (!reply.answer) return { text: reply.text };
  const { total, rows } = reply.answer;
  return { total, rows: rows.map((r) => ({ name: r.label, amount: r.amount })) };
}
