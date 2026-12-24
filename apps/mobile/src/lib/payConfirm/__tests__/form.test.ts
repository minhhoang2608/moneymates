import { amountEditText, amountFieldText, buildQrGroupExpense, canSubmit } from "../form";
import type { PayConfirmModel } from "../params";

const model: PayConfirmModel = {
  kind: "vietqr",
  bankName: "TPBank",
  bankBin: "970423",
  account: "0123456789",
  isDynamic: true,
  payload: "000201...",
};

describe("canSubmit", () => {
  it.each(["", "0", "abc", "-5"])("rejects %j", (t) => expect(canSubmit(t)).toBe(false));
  it.each(["55.000", "55k", "55000"])("accepts %j", (t) => expect(canSubmit(t)).toBe(true));
});

describe("buildQrGroupExpense", () => {
  it("makes Tôi the payer and splits equally across all members", () => {
    const now = new Date("2026-01-02T03:04:05Z");
    const members = [
      { id: "m1", isMe: true },
      { id: "m2", isMe: false },
      { id: "m3", isMe: false },
    ];
    expect(buildQrGroupExpense(model, { amount: 300000, categoryId: "c1", note: " PHO " }, "g1", members, now)).toEqual(
      {
        groupId: "g1",
        amount: 300000,
        payerMemberId: "m1",
        splitMode: "equal",
        shares: [{ memberId: "m1" }, { memberId: "m2" }, { memberId: "m3" }],
        occurredAt: "2026-01-02T03:04:05.000Z",
        categoryId: "c1",
        note: "PHO",
        source: "qr",
        qrData: "000201...",
      },
    );
  });
});

describe("amount field text (#914)", () => {
  it("shows 55.000đ when blurred and the typed text while focused", () => {
    expect(amountFieldText("55000", false)).toBe("55.000đ");
    expect(amountFieldText("55000", true)).toBe("55000");
    expect(amountFieldText("50k", false)).toBe("50.000đ");
  });
  it("keeps invalid text as typed", () => {
    expect(amountFieldText("abc", false)).toBe("abc");
    expect(amountEditText("abc")).toBe("abc");
  });
  it("edit text is integer digits", () => {
    expect(amountEditText("50k")).toBe("50000");
    expect(amountEditText("55000")).toBe("55000");
  });
});
