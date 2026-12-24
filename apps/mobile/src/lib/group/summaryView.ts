import type { GroupSettlementSummary, SettlementPaymentRow } from "../../db/repositories/settlementRepository";
import { vi } from "../../i18n/vi";
import { VND, type Currency } from "../currency/catalog";
import { formatMoney } from "../money";
import { formatSettlementItem, latestPaymentKey } from "../settlement";
import { vnToday } from "../target/clock";

export type SummaryRowView = {
  memberId: string;
  name: string;
  isMe: boolean;
  paid: string;
  owed: string;
  balance: string;
  tone: "positive" | "negative" | "zero";
};

export type SummaryItemView = {
  memberId: string;
  label: string;
  /** Still to pay (0 once cleared). */
  amount: number;
  hasQr: boolean;
  name: string;
  /** "Tôi trả <Tên>" rows: I am the one paying. */
  iPay: boolean;
  fullyPaid: boolean;
  /** "Đã trả 300.000đ" (partly paid) or "Đã trả 22/12" (cleared); null before the first payment. */
  paidCaption: string | null;
  /** The payment "Hoàn tác" removes: always the latest one. */
  lastPaymentId: string | null;
};

export type SummaryView = { rows: SummaryRowView[]; items: SummaryItemView[]; toCollect: number };

const MINUS = "−";

/** `22/12` in Vietnam time. */
function dayMonth(iso: string): string {
  const [, month, day] = vnToday(new Date(iso)).split("-");
  return `${day}/${month}`;
}

/** Signed balance: `+500.000đ`, `−400.000đ`, `0đ`. */
export function formatSigned(n: number, currency: Currency = VND): string {
  if (n === 0) return formatMoney(0, currency);
  return `${n > 0 ? "+" : MINUS}${formatMoney(Math.abs(n), currency)}`;
}

/** What is still to collect for me: the remaining of every settlement item paid to me. */
export function toCollectTotal(summary: Pick<GroupSettlementSummary, "items">, meId: string | undefined): number {
  return summary.items.filter((it) => it.to === meId).reduce((s, it) => s + it.remaining, 0);
}

export function toSummaryView(
  members: { id: string; displayName: string; isMe: boolean }[],
  summary: GroupSettlementSummary,
  meLabel: string,
  latestPayments?: Map<string, Pick<SettlementPaymentRow, "id" | "paid_at">>,
  currency: Currency = VND,
): SummaryView {
  const nameOf = (id: string) => {
    const m = members.find((x) => x.id === id);
    return m?.isMe ? meLabel : (m?.displayName ?? "");
  };
  const meId = members.find((m) => m.isMe)?.id;
  const rows = summary.rows.map<SummaryRowView>((r) => ({
    memberId: r.memberId,
    name: nameOf(r.memberId),
    isMe: r.isMe,
    paid: formatMoney(r.paid, currency),
    owed: formatMoney(r.owed, currency),
    balance: formatSigned(r.balance, currency),
    tone: r.balance > 0 ? "positive" : r.balance < 0 ? "negative" : "zero",
  }));
  const items = summary.items.map<SummaryItemView>((it) => {
    const last = latestPayments?.get(latestPaymentKey(it.memberId, it.direction)) ?? null;
    let paidCaption: string | null = null;
    if (it.fullyPaid) paidCaption = last ? vi.groupSummary.paidOn(dayMonth(last.paid_at)) : vi.groupSummary.markPaid;
    else if (it.paidAmount > 0) paidCaption = vi.groupSummary.paidSoFar(formatMoney(it.paidAmount, currency));
    return {
      memberId: it.memberId,
      label: formatSettlementItem(it.fullyPaid ? { ...it, amount: it.totalAmount } : it, nameOf, currency),
      amount: it.remaining,
      hasQr: !it.fullyPaid && it.to === meId,
      name: nameOf(it.memberId),
      iPay: it.direction === "pay_from_me",
      fullyPaid: it.fullyPaid,
      paidCaption,
      lastPaymentId: last?.id ?? null,
    };
  });
  const toCollect = toCollectTotal(summary, meId);
  return { rows, items, toCollect };
}
