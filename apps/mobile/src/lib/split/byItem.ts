import { splitEqual, type Share } from "./split";

export type BillItem = { id: string; name: string; amount: number; memberIds: string[] };

export type ByItemInput = {
  items: BillItem[];
  serviceFee?: number | null;
  tax?: number | null;
  /** Positive amount taken off the bill. */
  discount?: number | null;
  /** The bill total the shares must add up to. */
  total: number;
  /**
   * Stable member order (the group's member list, "Tôi" first). Members that
   * appear in items but not here follow in order of first appearance.
   */
  memberOrder?: string[];
};

export type ByItemResult =
  | { ok: true; shares: Share[]; difference: 0 }
  | { ok: false; reason: "itemWithoutPeople"; itemId: string }
  /** `difference` = items + fee + tax − discount − total (negative when the items fall short). */
  | { ok: false; reason: "totalMismatch"; difference: number };

function assertNonNegInt(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(`${label} must be a non-negative safe integer, got ${String(value)}`);
  }
}

function optionalAmount(value: number | null | undefined, label: string): number {
  if (value === null || value === undefined) return 0;
  assertNonNegInt(value, label);
  return value;
}

function memberOrderOf(items: BillItem[], memberOrder: string[] | undefined): string[] {
  const order: string[] = [];
  const seen = new Set<string>();
  const add = (id: string) => {
    if (!seen.has(id)) {
      seen.add(id);
      order.push(id);
    }
  };
  if (memberOrder) {
    if (new Set(memberOrder).size !== memberOrder.length) throw new Error("duplicate member ids in memberOrder");
    memberOrder.forEach(add);
  }
  for (const item of items) item.memberIds.forEach(add);
  return order;
}

/**
 * Distributes `amount` over `weights` in proportion, flooring each part and handing
 * the leftover smallest units one at a time to the largest fractional remainders (ties: input order).
 * Uses BigInt so the products stay exact for any safe-integer amounts.
 */
function distributeByWeight(amount: number, weights: number[]): number[] {
  const totalWeight = weights.reduce((s, w) => s + w, 0);
  const a = BigInt(amount);
  const tw = BigInt(totalWeight);
  const rows = weights.map((w, index) => {
    const product = a * BigInt(w);
    return { index, part: Number(product / tw), frac: product % tw };
  });
  let leftover = amount - rows.reduce((s, r) => s + r.part, 0);
  const order = [...rows].sort((x, y) => (x.frac === y.frac ? x.index - y.index : x.frac > y.frac ? -1 : 1));
  for (const row of order) {
    if (leftover <= 0) break;
    row.part += 1;
    leftover -= 1;
  }
  return rows.map((r) => r.part);
}

/**
 * Split a bill by item. Each item is split equally between the people who had it
 * (stable member order, remainder to the first). Service fee and tax are added and
 * the discount is taken off in proportion to each person's item subtotal, by largest
 * remainder. On success the shares sum exactly to `total`.
 */
export function splitByItem(input: ByItemInput): ByItemResult {
  const { items } = input;
  if (items.length === 0) throw new Error("items must not be empty");
  assertNonNegInt(input.total, "total");
  const serviceFee = optionalAmount(input.serviceFee, "serviceFee");
  const tax = optionalAmount(input.tax, "tax");
  const discount = optionalAmount(input.discount, "discount");

  const itemIds = new Set<string>();
  let itemsTotal = 0;
  for (const item of items) {
    if (itemIds.has(item.id)) throw new Error(`duplicate item id ${item.id}`);
    itemIds.add(item.id);
    assertNonNegInt(item.amount, `amount of item ${item.id}`);
    if (new Set(item.memberIds).size !== item.memberIds.length) {
      throw new Error(`duplicate member ids in item ${item.id}`);
    }
    itemsTotal += item.amount;
  }

  const empty = items.find((item) => item.memberIds.length === 0);
  if (empty) return { ok: false, reason: "itemWithoutPeople", itemId: empty.id };

  const computed = itemsTotal + serviceFee + tax - discount;
  if (!Number.isSafeInteger(computed)) throw new Error("bill sum is not a safe integer");
  if (computed !== input.total) {
    return { ok: false, reason: "totalMismatch", difference: computed - input.total };
  }

  const order = memberOrderOf(items, input.memberOrder);
  const position = new Map(order.map((id, i) => [id, i]));
  const subtotals = new Map<string, number>(order.map((id) => [id, 0]));
  for (const item of items) {
    const people = [...item.memberIds].sort((x, y) => position.get(x)! - position.get(y)!);
    const split = splitEqual(item.amount, people);
    if (!split.ok) throw new Error("unreachable: equal split failed");
    for (const s of split.shares) subtotals.set(s.memberId, subtotals.get(s.memberId)! + s.amount);
  }

  const participants = order.filter((id) => items.some((item) => item.memberIds.includes(id)));
  const base = participants.map((id) => subtotals.get(id)!);
  const adjustment = serviceFee + tax - discount;
  let deltas: number[];
  if (adjustment === 0) {
    deltas = participants.map(() => 0);
  } else if (itemsTotal === 0) {
    // Nothing to weigh by (all items are 0đ): share the fees equally. A net discount
    // is impossible here, because the total would be negative.
    const split = splitEqual(adjustment, participants);
    if (!split.ok) throw new Error("unreachable: equal split failed");
    deltas = split.shares.map((s) => s.amount);
  } else {
    const parts = distributeByWeight(Math.abs(adjustment), base);
    deltas = adjustment > 0 ? parts : parts.map((p) => -p);
  }

  return {
    ok: true,
    difference: 0,
    shares: participants.map((memberId, i) => ({ memberId, amount: base[i] + deltas[i] })),
  };
}
