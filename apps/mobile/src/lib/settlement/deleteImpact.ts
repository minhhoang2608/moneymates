import { computeBalances, type GroupExpense, type SettleMember, type SettlementPayment } from "./balances";

export type GroupState = {
  members: SettleMember[];
  expenses: (GroupExpense & { id: string })[];
  payments: SettlementPayment[];
};

export type MemberImpact = {
  memberId: string;
  /** Sum of this member's payments already marked paid (pay_to_me + pay_from_me). */
  paidByMember: number;
  oldBalance: number;
  newBalance: number;
  /** The debt direction changed (a settled member who ends up owed or owing counts). */
  directionChanged: boolean;
};

export type EditImpact = { impacts: MemberImpact[]; warnings: MemberImpact[] };

function impactOf(expenseId: string, state: GroupState, replacement: GroupExpense | null): EditImpact {
  if (!state.expenses.some((e) => e.id === expenseId)) {
    throw new RangeError(`Unknown expense id: ${expenseId}`);
  }
  const me = state.members.find((m) => m.isMe);
  const before = computeBalances({ members: state.members, expenses: state.expenses, payments: state.payments });
  const rest = state.expenses.filter((e) => e.id !== expenseId);
  const after = computeBalances({
    members: state.members,
    expenses: replacement ? [...rest, replacement] : rest,
    payments: state.payments,
  });
  const oldOf = new Map(before.map((b) => [b.memberId, b.balance]));
  const newOf = new Map(after.map((b) => [b.memberId, b.balance]));
  const paid = new Map<string, number>();
  for (const p of state.payments) {
    if (!p.paidAt) continue;
    const other = me && p.from === me.id ? p.to : p.from;
    paid.set(other, (paid.get(other) ?? 0) + p.amount);
  }
  const impacts = state.members
    .filter((m) => !m.isMe)
    .map((m): MemberImpact => {
      const oldBalance = oldOf.get(m.id) ?? 0;
      const newBalance = newOf.get(m.id) ?? 0;
      return {
        memberId: m.id,
        paidByMember: paid.get(m.id) ?? 0,
        oldBalance,
        newBalance,
        directionChanged: Math.sign(oldBalance) !== Math.sign(newBalance) && newBalance !== 0,
      };
    });
  return { impacts, warnings: impacts.filter((i) => i.paidByMember > 0 && i.directionChanged) };
}

/** Per-member balance impact of deleting an expense. `warnings` = members who already paid and flip direction. */
export function describeDeleteImpact(expenseId: string, state: GroupState): EditImpact {
  return impactOf(expenseId, state, null);
}

/** Same rules for replacing an expense with its edited version. */
export function describeEditImpact(expenseId: string, edited: GroupExpense, state: GroupState): EditImpact {
  return impactOf(expenseId, state, edited);
}
