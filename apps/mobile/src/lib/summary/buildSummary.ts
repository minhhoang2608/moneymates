import type { BankAccountRow } from "../../db/repositories";
import type { GroupSettlementSummary } from "../../db/repositories/settlementRepository";
import { buildPaybackQr } from "../group/paybackQr";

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
};

export type BuildSummaryInput = {
  groupName: string;
  members: { id: string; displayName: string; isMe: boolean }[];
  summary: GroupSettlementSummary;
  account:
    Pick<BankAccountRow, "bank_bin" | "bank_name" | "account_no" | "account_name" | "deleted_at"> | null | undefined;
  withQr?: boolean;
  meLabel: string;
};

function assertInt(name: string, n: number) {
  if (typeof n !== "number" || !Number.isSafeInteger(n)) throw new RangeError(`${name} must be an integer`);
}

/** Pure data for the "Gửi tổng kết" image. Integer VND only. */
export function buildSummary(input: BuildSummaryInput): SettlementSummaryData {
  const { groupName, members, summary, account, meLabel } = input;
  const withQr = input.withQr ?? true;
  const nameOf = new Map(members.map((m) => [m.id, m.isMe ? meLabel : m.displayName]));
  const itemOf = new Map(summary.items.map((it) => [it.memberId, it]));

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
    return {
      memberId: r.memberId,
      name: nameOf.get(r.memberId) ?? "",
      isMe: r.isMe,
      share: r.owed,
      paidAmount: r.isMe ? 0 : (item?.paidAmount ?? 0),
      remaining: r.isMe ? 0 : (item?.remaining ?? 0),
      status,
    };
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

  return { groupName, totalSpent, memberCount: members.length, members: out, qr, missingAccount };
}
