import type { GroupSettlementSummary, SettlementPaymentRow } from "../../db/repositories/settlementRepository";
import { vi } from "../../i18n/vi";
import { VND, type Currency } from "../currency/catalog";
import { vndToGroupCurrency } from "../money/exchangeRate";
import { formatMoney, formatMinor, vndLineBare } from "../money";
import { formatSettlementItem, latestPaymentKey } from "../settlement";
import type { VndSettlementItem } from "../settlement";
import { vnToday } from "../target/clock";

export type SummaryRowView = {
  memberId: string;
  name: string;
  isMe: boolean;
  paid: string;
  owed: string;
  balance: string;
  tone: "positive" | "negative" | "zero";
  /** Foreign groups with a rate: the "≈ …" lines under each cell. */
  paidVnd?: string;
  owedVnd?: string;
  balanceVnd?: string;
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
  /** Foreign groups: the debt in the group's currency ("35,50 USD"), shown under the VND label. */
  originalLine?: string;
  /** Foreign groups: what is still to pay in the group's currency ("16,27 USD"); follows the VND remaining. */
  remainingOriginal?: string;
};

export type SummaryView = {
  rows: SummaryRowView[];
  items: SummaryItemView[];
  toCollect: number;
  /** Foreign groups: what is still to collect in the group's currency (follows the VND payments). */
  toCollectOriginal?: string;
};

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

/** Signed balance without the currency suffix: `+165,00`, `−15,00`, `0,00`. */
function formatSignedBare(n: number, currency: Currency): string {
  if (n === 0) return formatMinor(0, currency);
  return `${n > 0 ? "+" : MINUS}${formatMinor(Math.abs(n), currency)}`;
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
  opts: { bareCells?: boolean } = {},
): SummaryView {
  const bare = opts.bareCells === true;
  const nameOf = (id: string) => {
    const m = members.find((x) => x.id === id);
    return m?.isMe ? meLabel : (m?.displayName ?? "");
  };
  const meId = members.find((m) => m.isMe)?.id;
  const rows = summary.rows.map<SummaryRowView>((r) => ({
    memberId: r.memberId,
    name: nameOf(r.memberId),
    isMe: r.isMe,
    paid: bare ? formatMinor(r.paid, currency) : formatMoney(r.paid, currency),
    owed: bare ? formatMinor(r.owed, currency) : formatMoney(r.owed, currency),
    balance: bare ? formatSignedBare(r.balance, currency) : formatSigned(r.balance, currency),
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

/**
 * Summary of a foreign-currency group with a rate. Table cells carry the original amount plus a "≈ VND" line; debts
 * come from `vndSettlement` (VND, `toVnd` of the whole balance), never from the sum of the "≈" lines.
 */
export function toFxSummaryView(
  members: { id: string; displayName: string; isMe: boolean }[],
  summary: GroupSettlementSummary,
  vnd: VndSettlementItem[],
  currency: Currency,
  rateX10000: number,
  meLabel: string,
  latestPayments?: Map<string, Pick<SettlementPaymentRow, "id" | "paid_at">>,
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
    paid: formatMinor(r.paid, currency),
    owed: formatMinor(r.owed, currency),
    balance: formatSignedBare(r.balance, currency),
    tone: r.balance > 0 ? "positive" : r.balance < 0 ? "negative" : "zero",
    paidVnd: vndLineBare(r.paid, currency, rateX10000, false) ?? undefined,
    owedVnd: vndLineBare(r.owed, currency, rateX10000, false) ?? undefined,
    balanceVnd: vndLineBare(r.balance, currency, rateX10000, true) ?? undefined,
  }));
  const balanceOf = new Map(summary.rows.map((r) => [r.memberId, r.balance]));
  let owedToMeOriginal = 0;
  const items = vnd.map<SummaryItemView>((it) => {
    const last = latestPayments?.get(latestPaymentKey(it.memberId, it.direction)) ?? null;
    const unpaidMinor = Math.abs(balanceOf.get(it.memberId) ?? 0);
    let remainingMinor = unpaidMinor;
    let remainingConvertible = true;
    if (it.fullyPaid) remainingMinor = 0;
    else if (it.paidAmount > 0) {
      const conv = vndToGroupCurrency(it.remaining, rateX10000, currency.minorDigits);
      if (conv.ok) remainingMinor = conv.minor;
      else remainingConvertible = false;
    }
    if (it.to === meId) owedToMeOriginal += remainingMinor;
    const original = formatMinor(Math.abs(balanceOf.get(it.memberId) ?? 0), currency);
    const originalLine = `${original} ${currency.code}`;
    let paidCaption: string | null = null;
    if (it.fullyPaid) {
      const base = last ? vi.groupSummary.paidOn(dayMonth(last.paid_at)) : vi.groupSummary.markPaid;
      paidCaption = `${base} · ${originalLine}`;
    } else if (it.paidAmount > 0) {
      paidCaption = vi.groupSummary.paidSoFar(formatMoney(it.paidAmount, VND));
    }
    const remainingOriginal =
      it.fullyPaid || !remainingConvertible ? undefined : `${formatMinor(remainingMinor, currency)} ${currency.code}`;
    return {
      memberId: it.memberId,
      remainingOriginal,
      label: formatSettlementItem(it.fullyPaid ? { ...it, amount: it.totalAmount } : it, nameOf, VND),
      amount: it.remaining,
      hasQr: !it.fullyPaid && it.to === meId,
      name: nameOf(it.memberId),
      iPay: it.direction === "pay_from_me",
      fullyPaid: it.fullyPaid,
      paidCaption,
      lastPaymentId: last?.id ?? null,
      originalLine: it.fullyPaid ? undefined : it.paidAmount > 0 ? remainingOriginal : originalLine,
    };
  });
  const toCollect = vnd.filter((it) => it.to === meId).reduce((s, it) => s + it.remaining, 0);
  return { rows, items, toCollect, toCollectOriginal: `${formatMinor(owedToMeOriginal, currency)} ${currency.code}` };
}

/** Who made the first payment, and so locked the rate: "me" for pay_from_me, otherwise the member who paid me. */
export function rateLockedBy(
  latestPayments: Map<string, Pick<SettlementPaymentRow, "paid_at">>,
  members: { id: string; displayName: string; isMe: boolean }[],
  meLabel: string,
): string | null {
  if (latestPayments.size === 0) return null;
  const earliest = [...latestPayments.entries()].sort((a, b) => a[1].paid_at.localeCompare(b[1].paid_at))[0];
  const [direction, memberId] = earliest[0].split(":");
  if (direction === "pay_from_me") return meLabel;
  const m = members.find((x) => x.id === memberId);
  return m ? (m.isMe ? meLabel : m.displayName) : null;
}
