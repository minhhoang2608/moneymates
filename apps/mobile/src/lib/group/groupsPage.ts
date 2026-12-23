import type { GroupSummary, OpenBalance } from "../../db/repositories";
import { vi } from "../../i18n/vi";
import { isGroupEnded } from "../target/clock";

/** One group of the Nhóm page. Amounts are integer VND and never negative. */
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
};

const unique = (names: string[]) => [...new Set(names.map((n) => n.trim()))];

/** Splits the groups into running and finished ones and adds up the open balances. Keeps the order of `groups`. */
export function buildGroupsPage(groups: GroupSummary[], balances: OpenBalance[], now: Date): GroupsPage {
  const sums = new Map(groups.map((g) => [g.id, { receivable: 0, payable: 0 }]));
  const debtors: string[] = [];
  for (const b of balances) {
    const sum = sums.get(b.groupId);
    if (!sum) continue;
    if (b.balance < 0) {
      sum.receivable -= b.balance;
      debtors.push(b.name);
    } else sum.payable += b.balance;
  }
  const rows = groups.map((group): GroupsPageRow => ({ group, ...sums.get(group.id)! }));
  return {
    active: rows.filter((r) => !isGroupEnded(r.group, now)),
    ended: rows.filter((r) => isGroupEnded(r.group, now)),
    receivable: rows.reduce((s, r) => s + r.receivable, 0),
    payable: rows.reduce((s, r) => s + r.payable, 0),
    debtorNames: unique(debtors),
    payableGroupNames: unique(rows.filter((r) => r.payable > 0).map((r) => r.group.name)),
  };
}

/** "Bình", "Bình và Chi", "Bình, Chi và 2 người khác". */
export function joinNames(names: string[], more: (n: number) => string): string {
  if (names.length <= 1) return names[0] ?? "";
  const last = names.length === 2 ? names[1] : more(names.length - 2);
  const first = names.length === 2 ? names[0] : names.slice(0, 2).join(", ");
  return `${first} ${vi.groups.and} ${last}`;
}
