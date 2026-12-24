import { amountEditText, amountFieldText, buildQrGroupExpense, canSubmit, payGroupRate } from "../form";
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

const members = [
  { id: "m1", isMe: true },
  { id: "m2", isMe: false },
  { id: "m3", isMe: false },
];
const now = new Date("2026-01-02T03:04:05Z");
const input = { amount: 300000, categoryId: "c1", note: " PHO " };

describe("buildQrGroupExpense", () => {
  it("makes Tôi the payer and splits equally across all members (VND group, amount unchanged)", () => {
    expect(buildQrGroupExpense(model, input, "g1", { currency: "VND", exchange_rate: null, members }, 0, now)).toEqual({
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
    });
  });

  it("AC1: converts 260.000đ at 1 USD = 26.000đ into 1000 cents", () => {
    const e = buildQrGroupExpense(
      model,
      { ...input, amount: 260000 },
      "g1",
      { currency: "USD", exchange_rate: 260_000_000, members },
      2,
      now,
    );
    expect(e.amount).toBe(1000);
    expect(e.payerMemberId).toBe("m1");
    expect(e.splitMode).toBe("equal");
    expect(e.shares).toHaveLength(3);
  });

  it("AC3: converts 100.000đ at 1 JPY = 170,5đ into 587 yen", () => {
    const e = buildQrGroupExpense(
      model,
      { ...input, amount: 100000 },
      "g1",
      { currency: "JPY", exchange_rate: 1_705_000, members },
      0,
      now,
    );
    expect(e.amount).toBe(587);
  });

  it("AC2: throws for a foreign group without a rate, never saving an unconverted amount", () => {
    expect(() =>
      buildQrGroupExpense(model, input, "g1", { currency: "USD", exchange_rate: null, members }, 2, now),
    ).toThrow("needs_rate");
  });
});

describe("payGroupRate", () => {
  it("needs no field for VND groups or groups with a rate", () => {
    expect(payGroupRate({ currency: "VND", exchange_rate: null }, "")).toEqual({
      needsField: false,
      rateX10000: null,
      ok: true,
    });
    expect(payGroupRate({ currency: "USD", exchange_rate: 260_000_000 }, "")).toMatchObject({
      needsField: false,
      ok: true,
    });
  });
  it.each(["", "0", "abc"])("rejects %j for a group without a rate", (t) => {
    expect(payGroupRate({ currency: "USD", exchange_rate: null }, t)).toEqual({
      needsField: true,
      rateX10000: null,
      ok: false,
    });
  });
  it("accepts 26.000", () => {
    expect(payGroupRate({ currency: "USD", exchange_rate: null }, "26.000")).toEqual({
      needsField: true,
      rateX10000: 260_000_000,
      ok: true,
    });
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
