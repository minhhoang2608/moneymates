import { parseReceipt } from "../parseReceipt";
import { genericRule, normaliseLines, RECEIPT_RULES, techcombankRule, tpbankRule } from "../rules";
import { matchReceipt } from "../match";
import { madeUp } from "./fixtures/madeUp";
import { tpbankUnlabelled } from "./fixtures/tpbank";

describe("made-up layouts", () => {
  it.each(madeUp.map((c) => [c.name, c] as const))("AC6/AC10: %s", (_n, c) => {
    expect(parseReceipt(c.lines)).toMatchObject(c.expected);
  });

  it.each(madeUp.map((c) => [c.name, c] as const))("AC8: generic rule alone: %s", (_n, c) => {
    const parsed = genericRule.parse(normaliseLines(c.lines));
    for (const [k, v] of Object.entries(c.expected)) {
      if (v === null) expect(parsed[k as keyof typeof parsed]).toBeUndefined();
      else expect(parsed[k as keyof typeof parsed]).toBe(v);
    }
  });
});

describe("Techcombank sender", () => {
  const lines = madeUp[0].lines;

  it("AC7: detected before the TPBank rule, even though the receipt names TPBank", () => {
    expect(RECEIPT_RULES.find((r) => r.detect(lines))?.id).toBe("techcombank");
    expect(parseReceipt(lines).bankName).toBe("TPBank");
  });

  it("AC7: does not detect a TPBank-app receipt", () => {
    expect(techcombankRule.detect(tpbankUnlabelled)).toBe(false);
    expect(tpbankRule.detect(tpbankUnlabelled)).toBe(true);
  });

  it("AC7: does not detect Techcombank as the receiving bank", () => {
    expect(techcombankRule.detect(["10.000 VND", "Ngân hàng: Techcombank", "Số tài khoản: 1903123456"])).toBe(false);
    expect(techcombankRule.detect(["Techcombank", "1903123456"])).toBe(false);
  });

  it("AC7: an unknown Techcombank layout still yields the amount", () => {
    expect(parseReceipt(["Techcombank", "Thanh toán", "VND 99,000"]).amount).toBe(99000);
  });

  it("AC5: the parsed receipt matches a pending hand-off", () => {
    const parsed = parseReceipt(lines);
    const now = new Date("2026-04-10T05:10:00.000Z");
    const pending = (minutes: number, account: string | null, name: string | null) => [
      {
        handOffId: "h1",
        startedAt: new Date(now.getTime() - minutes * 60000).toISOString(),
        amount: 250000,
        accountNumber: account,
        recipientName: name,
        paidSignal: null,
      },
    ];
    expect(matchReceipt(parsed, pending(10, "0123456789", null), now)?.handOffId).toBe("h1");
    expect(matchReceipt(parsed, pending(10, null, "Nguyen Van A"), now)?.handOffId).toBe("h1");
    expect(matchReceipt(parsed, pending(31, "0123456789", null), now)).toBeNull();
  });
});

describe("sender block", () => {
  it("AC3: the source account is never taken as the recipient's", () => {
    const p = parseReceipt([
      "Tài khoản nguồn",
      "Techcombank",
      "1903123456789",
      "Tới: NGUYEN VAN A",
      "ACB",
      "4445556667",
      "1.000 VND",
    ]);
    expect(p.accountNumber).toBe("4445556667");
    expect(p.bankName).toBe("ACB");
  });

  it("AC3: bank under a source label is not the receiving bank", () => {
    const p = parseReceipt([
      "Từ tài khoản: 1903123456789",
      "Ngân hàng: Techcombank",
      "Tới: NGUYEN VAN A",
      "Ngân hàng thụ hưởng: ACB",
      "Số tài khoản: 4445556667",
      "5.000 VND",
    ]);
    expect(p).toMatchObject({ bankName: "ACB", accountNumber: "4445556667", recipient: "NGUYEN VAN A" });
  });
});
