import { dayKeyOf } from "../history/groupByDay";
import { findCurrency, type Currency } from "../currency";

/** Fields of a group row the recap needs. Dates are the group's optional trip dates. */
export type RecapGroup = {
  id: string;
  name: string;
  start_date: string | null;
  end_date: string | null;
  /** ISO currency code; missing means VND. */
  currency?: string;
};
export type RecapMember = { id: string; name: string; is_me: boolean; deleted_at?: string | null };
/** One group expense. `amount` is integer minor units of the group currency; `occurred_at` is ISO UTC. */
export type RecapExpense = {
  id: string;
  amount: number;
  occurred_at: string;
  category_id: string;
  paid_by_member_id: string | null;
  note: string;
  deleted_at?: string | null;
};
export type RecapCategory = { id: string; name: string };

export type RecapExpenseHighlight = {
  id: string;
  name: string;
  amount: number;
  occurredAt: string;
  categoryId: string;
};

/** Trip recap highlights. Deliberately has no account number and no debt or balance field. */
export type TripRecap = {
  groupName: string;
  startDate: string | null;
  endDate: string | null;
  people: number;
  expenses: number;
  /** Group currency; every amount below is integer minor units of it (no rate, no VND conversion). */
  currency: Currency;
  total: number;
  /** Total per person, floored to integer minor units. */
  average: number;
  topPayer: { memberId: string; name: string; isMe: boolean; amount: number } | null;
  /** `day` is the Vietnam-local date "YYYY-MM-DD". */
  biggestDay: { day: string; amount: number };
  largestExpense: RecapExpenseHighlight;
  mostExpensiveMeal: RecapExpenseHighlight | null;
  /** Largest first. */
  categories: { categoryId: string; name: string; amount: number }[];
};

function resolveCurrency(code: string | undefined): Currency {
  const c = code ?? "VND";
  return findCurrency(c) ?? { code: c, nameVi: c, minorDigits: 2 as const };
}

const MEAL_CATEGORY = "Ăn uống";
const OTHER_CATEGORY = "Khác";

const norm = (s: string) => s.normalize("NFC").trim();

/** Earliest first: by date, then by id. */
function earlier(a: { at: string; id: string }, b: { at: string; id: string }): number {
  const ta = Date.parse(a.at);
  const tb = Date.parse(b.at);
  if (ta !== tb) return ta - tb;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** Largest amount wins; ties go to the earliest by date, then by id. */
function pickLargest<T>(items: T[], amount: (x: T) => number, key: (x: T) => { at: string; id: string }): T | null {
  let best: T | null = null;
  for (const item of items) {
    if (best === null) {
      best = item;
      continue;
    }
    const diff = amount(item) - amount(best);
    if (diff > 0 || (diff === 0 && earlier(key(item), key(best)) < 0)) best = item;
  }
  return best;
}

function highlight(e: RecapExpense): RecapExpenseHighlight {
  return { id: e.id, name: e.note, amount: e.amount, occurredAt: e.occurred_at, categoryId: e.category_id };
}

/**
 * Computes the trip recap of one group. Returns null when the group has no live expense,
 * so the recap entry can be hidden. Soft-deleted expenses and members are ignored.
 */
export function computeTripRecap(
  group: RecapGroup,
  members: RecapMember[],
  expenses: RecapExpense[],
  categories: RecapCategory[],
): TripRecap | null {
  const live = expenses.filter((e) => !e.deleted_at);
  if (live.length === 0) return null;
  for (const e of live) {
    if (!Number.isSafeInteger(e.amount) || e.amount < 0) {
      throw new Error(`expense ${e.id} amount must be a non-negative safe integer`);
    }
  }
  const people = members.filter((m) => !m.deleted_at);
  const memberById = new Map(people.map((m) => [m.id, m]));
  const categoryName = new Map(categories.map((c) => [c.id, c.name]));

  const total = live.reduce((s, e) => s + e.amount, 0);
  if (!Number.isSafeInteger(total)) throw new Error("total is not a safe integer");
  const average = people.length > 0 ? Math.floor(total / people.length) : 0;

  // Top payer: largest paid sum; ties → earliest first payment, then member id.
  const paid = new Map<string, { memberId: string; amount: number; firstAt: string; firstId: string }>();
  for (const e of live) {
    const payerId = e.paid_by_member_id;
    if (!payerId || !memberById.has(payerId)) continue;
    const row = paid.get(payerId);
    if (!row) {
      paid.set(payerId, { memberId: payerId, amount: e.amount, firstAt: e.occurred_at, firstId: e.id });
    } else {
      row.amount += e.amount;
      if (earlier({ at: e.occurred_at, id: e.id }, { at: row.firstAt, id: row.firstId }) < 0) {
        row.firstAt = e.occurred_at;
        row.firstId = e.id;
      }
    }
  }
  const payer = pickLargest(
    [...paid.values()],
    (p) => p.amount,
    (p) => ({ at: p.firstAt, id: p.memberId }),
  );
  const payerMember = payer ? memberById.get(payer.memberId)! : null;

  // Biggest day by Vietnam-local date; ties → earliest day.
  const byDay = new Map<string, number>();
  for (const e of live) {
    const day = dayKeyOf(e.occurred_at);
    byDay.set(day, (byDay.get(day) ?? 0) + e.amount);
  }
  const days = [...byDay.entries()].map(([day, amount]) => ({ day, amount }));
  const biggestDay = pickLargest(
    days,
    (d) => d.amount,
    (d) => ({ at: `${d.day}T00:00:00Z`, id: d.day }),
  )!;

  const expenseKey = (e: RecapExpense) => ({ at: e.occurred_at, id: e.id });
  const largest = pickLargest(live, (e) => e.amount, expenseKey)!;
  const meals = live.filter((e) => norm(categoryName.get(e.category_id) ?? "") === MEAL_CATEGORY);
  const meal = pickLargest(meals, (e) => e.amount, expenseKey);

  // Category sums, largest first; ties → category first seen earliest, then id.
  const byCategory = new Map<string, { amount: number; firstAt: string; firstId: string }>();
  for (const e of live) {
    const row = byCategory.get(e.category_id);
    if (!row) byCategory.set(e.category_id, { amount: e.amount, firstAt: e.occurred_at, firstId: e.id });
    else {
      row.amount += e.amount;
      if (earlier({ at: e.occurred_at, id: e.id }, { at: row.firstAt, id: row.firstId }) < 0) {
        row.firstAt = e.occurred_at;
        row.firstId = e.id;
      }
    }
  }
  const categoryTotals = [...byCategory.entries()]
    .sort(
      ([, a], [, b]) =>
        b.amount - a.amount || earlier({ at: a.firstAt, id: a.firstId }, { at: b.firstAt, id: b.firstId }),
    )
    .map(([categoryId, row]) => ({
      categoryId,
      name: categoryName.get(categoryId) ?? OTHER_CATEGORY,
      amount: row.amount,
    }));

  return {
    groupName: group.name,
    currency: resolveCurrency(group.currency),
    startDate: group.start_date ?? null,
    endDate: group.end_date ?? null,
    people: people.length,
    expenses: live.length,
    total,
    average,
    topPayer:
      payer && payerMember
        ? { memberId: payer.memberId, name: payerMember.name, isMe: payerMember.is_me, amount: payer.amount }
        : null,
    biggestDay,
    largestExpense: highlight(largest),
    mostExpensiveMeal: meal ? highlight(meal) : null,
    categories: categoryTotals,
  };
}
