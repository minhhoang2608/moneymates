import { DEFAULT_CATEGORIES } from "../../lib/category/defaults";
import { createPrng, type Prng } from "../../lib/perf/prng";
import { PERF_DATA_SIZE } from "../../lib/perf/targets";
import { computeBalances, type GroupExpense } from "../../lib/settlement";
import { splitByAmount, splitByPercent, splitEqual, type SplitResult } from "../../lib/split";
import { monthBounds } from "../../lib/history/filter";
import { shiftMonthKey } from "../../lib/stats/monthKey";
import type { expenseShares, groupMembers, groups, settlementPayments, transactions } from "../schema";

export const PERF_SEED = 580;
/** Last of the 24 months when the caller does not choose one, so tests never depend on today's date. */
export const PERF_END_MONTH = "2026-12";
/** Every expense whose note holds this word can be found by the search checks. */
export const PERF_SEARCH_WORD = "lẩu";

type Row<T extends { $inferInsert: unknown }> = T["$inferInsert"];

export type PerfDataset = {
  groups: Row<typeof groups>[];
  members: (Row<typeof groupMembers> & { id: string })[];
  transactions: Row<typeof transactions>[];
  shares: Row<typeof expenseShares>[];
  settlements: Row<typeof settlementPayments>[];
};

const PLACES = ["Đà Lạt", "Nha Trang", "Hội An", "Phú Quốc", "Sa Pa", "Vũng Tàu", "Huế", "Cần Thơ", "Mũi Né", "Hà Nội"];
/** The nine people besides Tôi. */
const NAMES = ["An", "Bình", "Chi", "Dũng", "Hà", "Khánh", "Linh", "Nam", "Oanh"];
const NOTES = [
  "Ăn sáng",
  "Cà phê",
  "Lẩu bò",
  "Taxi",
  "Khách sạn",
  "Vé tham quan",
  "Đi chợ",
  "Xăng xe",
  "Trà sữa",
  "Bún chả",
];
const CATEGORY_IDS = DEFAULT_CATEGORIES.filter((c) => c.type === "expense").map((c) => c.id);
const DAY_MS = 24 * 60 * 60 * 1000;

function base(rng: Prng, at: string) {
  return { id: rng.uuid(), created_at: at, updated_at: at, deleted_at: null, owner_id: null };
}

function sharesOf(result: SplitResult) {
  if (!result.ok) throw new Error(`Perf seed produced an invalid split: ${result.reason}`);
  return result.shares;
}

/** Mostly equal splits; every 5th expense is split by amount and every 7th by percent. */
function split(index: number, amount: number, memberIds: string[]) {
  if (index % 5 === 0) {
    const parts = sharesOf(splitEqual(amount, memberIds));
    // Move 1.000đ from the first to the last person, so the amounts are not an equal split.
    const moved = parts.map((p, i) => ({
      ...p,
      amount: p.amount + (i === 0 ? -1000 : i === parts.length - 1 ? 1000 : 0),
    }));
    const shares = sharesOf(splitByAmount(amount, moved));
    return { mode: "amount" as const, shares: shares.map((s) => ({ ...s, value: s.amount as number | null })) };
  }
  if (index % 7 === 0) {
    const bps = sharesOf(splitEqual(10_000, memberIds)).map((s) => ({ memberId: s.memberId, bp: s.amount }));
    const shares = sharesOf(splitByPercent(amount, bps));
    return { mode: "percent" as const, shares: shares.map((s, i) => ({ ...s, value: bps[i].bp as number | null })) };
  }
  const shares = sharesOf(splitEqual(amount, memberIds));
  return { mode: "equal" as const, shares: shares.map((s) => ({ ...s, value: null as number | null })) };
}

/**
 * The performance data set of the plan (§ 9): 5.000 group expenses in 30 groups of 10 people over 24 months, with
 * splits and settlements. Pure and deterministic: the same `endMonth` and `seed` always give identical rows.
 * With `foreignGroups`, the first group is in USD with a rate (1 USD = 26.000đ) and the second in JPY without one.
 */
export function buildPerfDataset({
  endMonth = PERF_END_MONTH,
  seed = PERF_SEED,
  foreignGroups = false,
}: { endMonth?: string; seed?: number; foreignGroups?: boolean } = {}): PerfDataset {
  const rng = createPrng(seed);
  const size = PERF_DATA_SIZE;
  const months = Array.from({ length: size.months }, (_, i) => shiftMonthKey(endMonth, i - size.months + 1));
  const bounds = months.map(monthBounds);
  const start = bounds[0].from;
  const out: PerfDataset = { groups: [], members: [], transactions: [], shares: [], settlements: [] };

  const perGroup = Array.from({ length: size.groups }, (_, g) => {
    const group = { ...base(rng, start), name: `${PLACES[g % PLACES.length]} ${g + 1}`, icon: "" };
    out.groups.push(group);
    const members = Array.from({ length: size.membersPerGroup }, (_unused, m) => ({
      ...base(rng, start),
      group_id: group.id,
      name: m === 0 ? "" : NAMES[m - 1],
      is_me: m === 0,
    }));
    out.members.push(...members);
    return { group, members, expenses: [] as GroupExpense[] };
  });

  for (let i = 0; i < size.expenses; i++) {
    const { group, members, expenses } = perGroup[i % size.groups];
    // Every group is active in every month, which is the worst case for the month and group queries.
    const { from, to } = bounds[Math.floor(i / size.groups) % size.months];
    const days = (Date.parse(to) - Date.parse(from)) / DAY_MS;
    const at = new Date(
      Date.parse(from) + rng.int(0, days - 1) * DAY_MS + rng.int(6 * 60, 22 * 60) * 60_000,
    ).toISOString();
    const amount = rng.int(20, 2000) * 1000;
    // One in four expenses leaves some people out; Tôi always takes part.
    const ids = members.map((m) => m.id).slice(0, i % 4 === 0 ? rng.int(2, size.membersPerGroup) : undefined);
    const payer = rng.pick(members).id;
    const { mode, shares } = split(i, amount, ids);
    const transaction = {
      ...base(rng, at),
      type: "expense" as const,
      amount,
      currency: "VND",
      category_id: rng.pick(CATEGORY_IDS),
      note: rng.pick(NOTES),
      occurred_at: at,
      group_id: group.id,
      paid_by_member_id: payer,
      split_mode: mode,
    };
    out.transactions.push(transaction);
    for (const s of shares) {
      out.shares.push({
        ...base(rng, at),
        transaction_id: transaction.id,
        member_id: s.memberId,
        amount: s.amount,
        value: s.value,
      });
    }
    expenses.push({
      paidBy: payer,
      amount,
      shares: Object.fromEntries(shares.map((s) => [s.memberId, s.amount])),
    });
  }

  // "Tôi thu hộ": in each group a third of the people settled in full, a third in part, the rest not at all.
  const paidAt = new Date(Date.parse(bounds[bounds.length - 1].to) - 60_000).toISOString();
  for (const { group, members, expenses } of perGroup) {
    const balances = computeBalances({
      members: members.map((m) => ({ id: m.id, name: m.name, isMe: m.is_me })),
      expenses,
    });
    balances.slice(1).forEach(({ memberId, balance }, i) => {
      const owed = Math.abs(balance);
      const amount = i % 3 === 0 ? owed : i % 3 === 1 ? Math.floor(owed / 2) : 0;
      if (amount === 0) return;
      out.settlements.push({
        ...base(rng, paidAt),
        group_id: group.id,
        member_id: memberId,
        amount,
        currency: "VND",
        direction: balance < 0 ? "pay_to_me" : "pay_from_me",
        paid_at: paidAt,
      });
    });
  }
  if (foreignGroups) {
    const [usd, jpy] = out.groups;
    usd.currency = "USD";
    usd.exchange_rate = 260_000_000;
    jpy.currency = "JPY";
    for (const t of out.transactions) {
      if (t.group_id === usd.id) t.currency = "USD";
      else if (t.group_id === jpy.id) t.currency = "JPY";
    }
  }
  return out;
}
