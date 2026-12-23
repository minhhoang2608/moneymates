export type PartialPaymentReason = "not_integer" | "zero" | "negative" | "above_remaining" | "nothing_remaining";

export type PartialPaymentCheck = { ok: true } | { ok: false; reason: PartialPaymentReason };

function assertInt(n: number, name: string): void {
  if (typeof n !== "number" || !Number.isSafeInteger(n)) throw new RangeError(`${name} must be an integer`);
}

/** What is still owed on a settlement item after the given payments (integer VND, never below 0). */
export function remainingAmount(itemAmount: number, payments: { amount: number }[]): number {
  assertInt(itemAmount, "itemAmount");
  let paid = 0;
  for (const p of payments) {
    assertInt(p.amount, "payment amount");
    paid += p.amount;
  }
  return Math.max(0, itemAmount - paid);
}

/** Checks a partial payment against the remaining amount. Returns a reason code when rejected. */
export function validatePartialPayment(amount: number, remaining: number): PartialPaymentCheck {
  if (typeof amount !== "number" || !Number.isSafeInteger(amount)) return { ok: false, reason: "not_integer" };
  if (amount === 0) return { ok: false, reason: "zero" };
  if (amount < 0) return { ok: false, reason: "negative" };
  if (remaining <= 0) return { ok: false, reason: "nothing_remaining" };
  if (amount > remaining) return { ok: false, reason: "above_remaining" };
  return { ok: true };
}

/** Quick-fill amounts: the full remainder and half of it (floor). No half when it would be 0đ. */
export function quickAmounts(remaining: number): { full: number; half: number | null } {
  assertInt(remaining, "remaining");
  const full = Math.max(0, remaining);
  return { full, half: full > 1 ? Math.floor(full / 2) : null };
}

/** Key of a member's payments in one direction: the same member can have paid me and been paid by me. */
export function latestPaymentKey(memberId: string, direction: "pay_to_me" | "pay_from_me"): string {
  return `${direction}:${memberId}`;
}
