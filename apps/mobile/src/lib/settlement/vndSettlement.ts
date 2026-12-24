import { toVnd } from "../money/exchangeRate";
import { computeBalances, type GroupExpense, type SettleMember, type SettlementPayment } from "./balances";
import type { SettlementItem } from "./settlementList";

export type VndSettlementItem = SettlementItem & {
  memberId: string;
  direction: "pay_to_me" | "pay_from_me";
  totalAmount: number;
  paidAmount: number;
  remaining: number;
  fullyPaid: boolean;
};

export type VndSettlementResult = { kind: "vnd"; items: VndSettlementItem[] } | { kind: "no_rate" };

/**
 * Settlement of a foreign-currency group in VND. Each other member's whole balance (original minor units, payments
 * excluded) is converted once with `toVnd`; the VND payments are applied afterwards. Without a rate: `no_rate`.
 * `payments` are VND amounts.
 */
export function vndSettlement(input: {
  members: SettleMember[];
  expenses: GroupExpense[];
  payments: SettlementPayment[];
  currency: { minorDigits: number };
  rateX10000: number | null;
}): VndSettlementResult {
  const { members, expenses, payments, currency, rateX10000 } = input;
  if (rateX10000 === null) return { kind: "no_rate" };
  const me = members.find((m) => m.isMe);
  if (!me) return { kind: "vnd", items: [] };
  const balances = computeBalances({ members, expenses });
  const items: VndSettlementItem[] = [];
  for (const m of members) {
    if (m.id === me.id) continue;
    const balance = balances.find((b) => b.memberId === m.id)?.balance ?? 0;
    const debt = toVnd(-balance, currency, rateX10000); // > 0: m owes me
    let toMe = 0;
    let fromMe = 0;
    for (const p of payments) {
      if (!p.paidAt) continue;
      if (p.from === m.id && p.to === me.id) toMe += p.amount;
      else if (p.from === me.id && p.to === m.id) fromMe += p.amount;
    }
    if (debt === 0 && toMe === 0 && fromMe === 0) continue;
    const net = debt - toMe + fromMe;
    const direction: VndSettlementItem["direction"] =
      net > 0
        ? "pay_to_me"
        : net < 0
          ? "pay_from_me"
          : debt !== 0
            ? debt > 0
              ? "pay_to_me"
              : "pay_from_me"
            : toMe >= fromMe
              ? "pay_to_me"
              : "pay_from_me";
    const remaining = Math.abs(net);
    const paidAmount = direction === "pay_to_me" ? toMe : fromMe;
    const totalAmount = net === 0 && debt === 0 ? paidAmount : remaining + paidAmount;
    items.push({
      from: direction === "pay_to_me" ? m.id : me.id,
      to: direction === "pay_to_me" ? me.id : m.id,
      amount: remaining,
      memberId: m.id,
      direction,
      totalAmount,
      paidAmount,
      remaining,
      fullyPaid: remaining === 0,
    });
  }
  return { kind: "vnd", items };
}
