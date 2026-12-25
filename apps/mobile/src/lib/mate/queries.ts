import type { Repositories } from "../../db/RepositoriesProvider";
import type { GroupSpentFilter, GroupSpentPart } from "../../db/repositories";
import { vi } from "../../i18n/vi";
import type { MateAnswer, MateReply } from "./chat";
import { dayLabel } from "./dayLabel";
import { toLocalDate } from "./dayWords";
import type { MateGroup } from "./groupDetect";
import type { MateCategory } from "./parseExpense";
import type { MateQuery, MateQueryFilter } from "./parseQuery";

export type MateQueryRepos = Pick<Repositories, "groupExpenses" | "settlements">;
export type MateQueryContext = {
  group: MateGroup;
  categories: readonly MateCategory[];
  now: Date;
  /** Puts the group name in the answer: it is not the group on the card, or the AI read the question. */
  nameGroup: boolean;
};

const t = vi.mate.query;
/** Rows of a list before "N … khác". People are always all listed. */
const MAX_ROWS = 5;
const OTHER = "Khác";

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Answers a question with fixed templates and numbers read from the device. Read-only. */
export async function answerMateQuery(
  { groupExpenses, settlements }: MateQueryRepos,
  { type, filter, largestFirst }: MateQuery,
  { group, categories, now, nameGroup }: MateQueryContext,
): Promise<MateReply> {
  const isMe = (id: string) => group.members.some((m) => m.isMe && m.id === id);
  const nameOf = (id: string) => {
    return isMe(id) ? vi.groups.me : (group.members.find((m) => m.id === id)?.name ?? "");
  };
  const categoryName = (id: string) => categories.find((c) => c.id === id)?.name ?? OTHER;
  const day = (date: string) => dayLabel(date, now) ?? t.today;
  const card = (parts: (string | false | undefined)[], rest: Omit<MateAnswer, "title">): MateReply => ({
    text: "",
    answer: {
      title: [nameGroup && group.name, ...parts].filter(Boolean).join(" · "),
      ...(group.currency && group.currency.code !== "VND" ? { currency: group.currency } : {}),
      ...rest,
    },
  });
  const openSummary = { groupId: group.id, label: t.openSummary };

  /** The same balances as Tổng kết. */
  async function debts(): Promise<MateReply> {
    const { items } = await settlements.getGroupSummary(group.id);
    const open = items.filter((i) => i.remaining > 0);
    if (filter.memberId) {
      const name = nameOf(filter.memberId);
      const item = open.find((i) => i.memberId === filter.memberId);
      if (!item) return { text: t.settledWith(name) };
      const toMe = item.direction === "pay_to_me";
      return card([toMe ? t.owesMe(name) : t.iOweOne(name)], {
        total: item.remaining,
        rows: [],
        summary: toMe ? { ...openSummary, label: t.collect } : openSummary,
      });
    }
    const toMe = type === "owed_to_me";
    const rows = open
      .filter((i) => (i.direction === "pay_to_me") === toMe)
      .map((i) => ({ label: nameOf(i.memberId), amount: i.remaining }))
      .sort((a, b) => b.amount - a.amount);
    if (rows.length === 0) return { text: (toMe ? t.nobodyOwesMe : t.iOweNobody)(group.name) };
    return card([toMe ? t.owedToMe : t.iOwe, t.people(rows.length)], {
      total: rows.reduce((sum, r) => sum + r.amount, 0),
      rows,
      summary: toMe ? { ...openSummary, label: t.collect } : openSummary,
    });
  }

  const spent = ({ categoryId, memberId, date }: MateQueryFilter): GroupSpentFilter => ({
    categoryId,
    payerMemberId: memberId,
    date,
  });
  /** "An đã chi · Ăn uống · Hôm qua" */
  const subject = [
    filter.memberId && t.paidBy(isMe(filter.memberId) ? t.you : nameOf(filter.memberId)),
    filter.categoryId && categoryName(filter.categoryId),
    filter.date && day(filter.date),
  ].filter(Boolean) as string[];
  const nothing = (): MateReply => ({
    text: subject.length > 0 ? t.noneFor(subject.join(" · ")) : t.none(group.name),
  });

  async function breakdown(by: "category" | "payer" | "day"): Promise<MateReply> {
    const parts = await groupExpenses.spentInGroupBy(group.id, by, spent(filter));
    if (parts.length === 0) return nothing();
    if (largestFirst) parts.sort((a, b) => b.total - a.total);
    const { title, label, rest } = {
      category: { title: t.byCategory, label: categoryName, rest: t.categories },
      payer: { title: t.byPerson, label: nameOf, rest: t.people },
      day: { title: t.byDay, label: day, rest: t.days },
    }[by];
    const sum = (list: GroupSpentPart[], of: "total" | "count") => list.reduce((s, p) => s + p[of], 0);
    // One hidden row would take as much room as the row itself.
    const shown = by === "payer" || parts.length <= MAX_ROWS + 1 ? parts : parts.slice(0, MAX_ROWS);
    const hidden = parts.slice(shown.length);
    return card([title, ...subject, t.expenses(sum(parts, "count"))], {
      total: sum(parts, "total"),
      rows: [
        ...shown.map((p) => ({ label: label(p.key), amount: p.total })),
        ...(hidden.length > 0 ? [{ label: t.more(rest(hidden.length)), amount: sum(hidden, "total") }] : []),
      ],
      ...(by === "payer" && { summary: openSummary }),
    });
  }

  async function recent(): Promise<MateReply> {
    const list = await groupExpenses.listSpentInGroup(group.id, { ...spent(filter), order: "newest", limit: MAX_ROWS });
    if (list.length === 0) return nothing();
    return card([t.recent, ...subject], {
      total: null,
      rows: list.map((e) => ({
        label: `${capitalize(e.note || categoryName(e.category_id))} · ${day(toLocalDate(new Date(e.occurred_at)))}`,
        amount: e.amount,
      })),
    });
  }

  /** One category, person or day, or any of them together, with its largest expenses. */
  async function total(): Promise<MateReply> {
    const { total: sum, count } = await groupExpenses.spentInGroup(group.id, spent(filter));
    if (count === 0) return nothing();
    if (subject.length === 0) {
      return card([t.groupTotal, t.expenses(count)], { total: sum, rows: [], summary: openSummary });
    }
    if (filter.memberId && subject.length === 1) {
      const { rows } = await settlements.getGroupSummary(group.id);
      const owed = rows.find((r) => r.memberId === filter.memberId)?.owed ?? 0;
      return card([...subject, t.expenses(count)], {
        total: sum,
        rows: [{ label: t.share, amount: owed }],
        summary: openSummary,
      });
    }
    const limit = count <= MAX_ROWS + 1 ? MAX_ROWS + 1 : MAX_ROWS;
    const list = await groupExpenses.listSpentInGroup(group.id, { ...spent(filter), order: "largest", limit });
    const hidden = count - list.length;
    const rest = sum - list.reduce((s, e) => s + e.amount, 0);
    return card([...subject, t.expenses(count)], {
      total: sum,
      rows: [
        ...list.map((e) => ({ label: capitalize(e.note || categoryName(e.category_id)), amount: e.amount })),
        ...(hidden > 0 ? [{ label: t.more(t.expenses(hidden)), amount: rest }] : []),
      ],
    });
  }

  if (type === "owed_to_me" || type === "i_owe") return debts();
  if (type === "recent") return recent();
  if (type === "by_category" && !filter.categoryId) return breakdown("category");
  if (type === "by_person" && !filter.memberId) return breakdown("payer");
  if (type === "by_day" && !filter.date) return breakdown("day");
  return total();
}
