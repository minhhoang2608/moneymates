import type { BankAccountRow } from "../../db/repositories";
import type { GroupSettlementSummary } from "../../db/repositories/settlementRepository";
import type { Currency } from "../currency/catalog";
import { buildPaybackQr } from "../group/paybackQr";
import { formatMinor, rateLine, vndLine } from "../money";
import { vndToGroupCurrency } from "../money/exchangeRate";
import type { VndSettlementItem } from "../settlement";

export type SummaryMemberStatus = "me" | "to_send" | "paid" | "to_receive" | "settled";

export type SummaryMember = {
  memberId: string;
  name: string;
  isMe: boolean;
  /** The member's split share (what they owe for the group's expenses). */
  share: number;
  paidAmount: number;
  remaining: number;
  status: SummaryMemberStatus;
  /** Foreign groups only: "35,50 USD", "≈ 923.000đ" and the original-currency debt line under the VND amount. */
  shareText?: string;
  shareVnd?: string;
  originalLine?: string;
};

export type SummaryQr = {
  payload: string;
  bankName: string;
  bankBin: string;
  accountNo: string;
  holder: string;
};

export type SettlementSummaryData = {
  groupName: string;
  /** Sum of expense payments only; settlement payments are not included. */
  totalSpent: number;
  memberCount: number;
  members: SummaryMember[];
  qr: SummaryQr | null;
  /** The group has no usable receiving account (reported whatever `withQr` is). */
  missingAccount: boolean;
  /** Foreign groups with a rate only: texts for the header. */
  fx?: { totalText: string; totalVnd: string; rate: string; shareText: string | null };
};

export type BuildSummaryInput = {
  groupName: string;
  members: { id: string; displayName: string; isMe: boolean }[];
  summary: GroupSettlementSummary;
  account:
    Pick<BankAccountRow, "bank_bin" | "bank_name" | "account_no" | "account_name" | "deleted_at"> | null | undefined;
  withQr?: boolean;
  meLabel: string;
  /** Foreign-currency group with a rate: debts come from the VND settlement, the original is shown small. */
  fx?: { currency: Currency; rateX10000: number; vnd: VndSettlementItem[] };
};

function assertInt(name: string, n: number) {
  if (typeof n !== "number" || !Number.isSafeInteger(n)) throw new RangeError(`${name} must be an integer`);
}

/** Pure data for the "Gửi tổng kết" image. Integer VND only. */
export function buildSummary(input: BuildSummaryInput): SettlementSummaryData {
  const { groupName, members, summary, account, meLabel } = input;
  const withQr = input.withQr ?? true;
  const nameOf = new Map(members.map((m) => [m.id, m.isMe ? meLabel : m.displayName]));
  const fx = input.fx;
  const itemOf = new Map<string, Pick<VndSettlementItem, "direction" | "paidAmount" | "remaining" | "fullyPaid">>(
    (fx ? fx.vnd : summary.items).map((it) => [it.memberId, it]),
  );

  let totalSpent = 0;
  const out: SummaryMember[] = summary.rows.map((r) => {
    assertInt("paid", r.paid);
    assertInt("owed", r.owed);
    totalSpent += r.paid;
    const item = itemOf.get(r.memberId);
    if (item) {
      assertInt("paidAmount", item.paidAmount);
      assertInt("remaining", item.remaining);
    }
    let status: SummaryMemberStatus = "settled";
    if (r.isMe) status = "me";
    else if (item?.direction === "pay_to_me") status = item.remaining > 0 ? "to_send" : "paid";
    else if (item?.direction === "pay_from_me" && item.remaining > 0) status = "to_receive";
    const member: SummaryMember = {
      memberId: r.memberId,
      name: nameOf.get(r.memberId) ?? "",
      isMe: r.isMe,
      share: r.owed,
      paidAmount: r.isMe ? 0 : (item?.paidAmount ?? 0),
      remaining: r.isMe ? 0 : (item?.remaining ?? 0),
      status,
    };
    if (fx) {
      const code = fx.currency.code;
      member.shareText = `${formatMinor(r.owed, fx.currency)} ${code}`;
      member.shareVnd = vndLine(r.owed, fx.currency, fx.rateX10000) ?? undefined;
      if (!r.isMe && item) {
        let minor = Math.abs(r.balance);
        if (!item.fullyPaid && item.paidAmount > 0) {
          const conv = vndToGroupCurrency(item.remaining, fx.rateX10000, fx.currency.minorDigits);
          if (conv.ok) minor = conv.minor;
        }
        member.originalLine = `${formatMinor(minor, fx.currency)} ${code}`;
      }
    }
    return member;
  });

  const qrResult = buildPaybackQr({ groupName, account });
  const missingAccount = qrResult.kind === "no_account";
  const qr: SummaryQr | null =
    withQr && qrResult.kind === "qr"
      ? {
          payload: qrResult.payload,
          bankName: qrResult.bankName,
          bankBin: qrResult.bankBin,
          accountNo: qrResult.accountNo,
          holder: qrResult.holder,
        }
      : null;

  const result: SettlementSummaryData = {
    groupName,
    totalSpent,
    memberCount: members.length,
    members: out,
    qr,
    missingAccount,
  };
  if (fx) {
    result.fx = {
      totalText: `${formatMinor(totalSpent, fx.currency)} ${fx.currency.code}`,
      totalVnd: vndLine(totalSpent, fx.currency, fx.rateX10000) ?? "",
      rate: rateLine(fx.currency, fx.rateX10000) ?? "",
      shareText: out.length > 0 && out.every((m) => m.share === out[0].share) ? (out[0].shareText ?? null) : null,
    };
  }
  return result;
}
