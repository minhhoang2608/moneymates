import type { GroupSummary, OpenBalance } from "../../db/repositories";
import { vi } from "../../i18n/vi";
import type { Unconverted } from "../stats/fxTotals";
import { isGroupEnded } from "../target/clock";

/**
 * One group of the Nhóm page. Amounts are integers in the group's own currency (VND for most groups) and never
 * negative.
 */
export type GroupsPageRow = {
  group: GroupSummary;
  /** What members still owe me in this group. */
  receivable: number;
  /** What I still owe members in this group. Both can be > 0: members only settle with me. */
  payable: number;
};

export type GroupsPage = {
  active: GroupsPageRow[];
  ended: GroupsPageRow[];
  receivable: number;
  payable: number;
  /** People who owe me, each name once. */
  debtorNames: string[];
  /** Groups where I owe somebody, each name once. */
  payableGroupNames: string[];
  /** Groups without an exchange rate, per group in its currency, signed: + they owe me, − I owe them. */
  unconverted: Unconverted[];
};

const unique = (names: string[]) => [...new Set(names.map((n) => n.trim()))];

/** Splits the groups into running and finished ones and adds up the open balances. Keeps the order of `groups`. */
export function buildGroupsPage(groups: GroupSummary[], balances: OpenBalance[], now: Date): GroupsPage {
  const sums = new Map(groups.map((g) => [g.id, { receivable: 0, payable: 0 }]));
  const debtors: string[] = [];
  const unconverted = new Map<string, Unconverted>();
  let receivable = 0;
  let payable = 0;
  for (const b of balances) {
    const sum = sums.get(b.groupId);
    if (!sum) continue;
    if (b.originalBalance < 0) {
      sum.receivable -= b.originalBalance;
      debtors.push(b.name);
    } else if (b.originalBalance > 0) sum.payable += b.originalBalance;
    if (b.converted) {
      // Only VND debts of groups with a rate add up across groups.
      if (b.balance < 0) receivable -= b.balance;
      else payable += b.balance;
    } else {
      const u = unconverted.get(b.groupId) ?? { groupId: b.groupId, currency: b.currency, amount: 0 };
      u.amount -= b.originalBalance;
      unconverted.set(b.groupId, u);
    }
  }
  const rows = groups.map((group): GroupsPageRow => ({ group, ...sums.get(group.id)! }));
  return {
    active: rows.filter((r) => !isGroupEnded(r.group, now)),
    ended: rows.filter((r) => isGroupEnded(r.group, now)),
    receivable,
    payable,
    debtorNames: unique(debtors),
    payableGroupNames: unique(rows.filter((r) => r.payable > 0).map((r) => r.group.name)),
    unconverted: [...unconverted.values()]
      .filter((u) => u.amount !== 0)
      .sort((a, b) => a.currency.localeCompare(b.currency) || a.groupId.localeCompare(b.groupId)),
  };
}

/** "Bình", "Bình và Chi", "Bình, Chi và 2 người khác". */
export function joinNames(names: string[], more: (n: number) => string): string {
  if (names.length <= 1) return names[0] ?? "";
  const last = names.length === 2 ? names[1] : more(names.length - 2);
  const first = names.length === 2 ? names[0] : names.slice(0, 2).join(", ");
  return `${first} ${vi.groups.and} ${last}`;
}
