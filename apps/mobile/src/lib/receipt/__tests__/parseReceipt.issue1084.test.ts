import { parseReceipt } from "../parseReceipt";
import { extractCurrencyAmount } from "../fields";
import { all, momoOrder, momoShop, momoTransfer, namA, stripDiacritics } from "./fixtures/issue1084";

describe("#1084 receipt layouts", () => {
  it("AC1: Nam A Bank", () => {
    const r = parseReceipt(namA.rows);
    expect(r).toEqual(namA.expected);
    expect(r.recipient).not.toBe("CUA HANG D");
  });

  it("AC2: MoMo shop payment", () => {
    expect(parseReceipt(momoShop.rows)).toEqual(momoShop.expected);
  });

  it("AC2/AC4: MoMo shop payment with d for đ", () => {
    const rows = momoShop.rows.map((r) => r.replace("-50.000đ", "-50.000d"));
    expect(parseReceipt(rows).amount).toBe(50000);
  });

  it("AC7: MoMo transfer", () => {
    expect(parseReceipt(momoTransfer.rows)).toEqual(momoTransfer.expected);
  });

  it("AC8: MoMo order", () => {
    expect(parseReceipt(momoOrder.rows)).toEqual(momoOrder.expected);
  });

  it.each(all.map((c) => [c.name, c] as const))("AC5: %s without diacritics", (_n, c) => {
    const parsed = parseReceipt(c.rows.map(stripDiacritics));
    const expected = { ...c.expected, message: c.expected.message ? stripDiacritics(c.expected.message) : null };
    expect(parsed).toEqual(expected);
  });
});

describe("#1084 wrapped lines and logo rows", () => {
  it("AC3: a wrapped order id next to a wallet logo is not an account", () => {
    const r = parseReceipt(["-10.000đ", "Mã đơn hàng | AB_12", "00000001", "momo | Thanh toán nhanh"]);
    expect(r.accountNumber).toBeNull();
    expect(r.bankName).toBeNull();
  });

  it("AC3: a wrapped transaction id next to a bank logo is not an account", () => {
    const r = parseReceipt(["-10.000đ", "Mã giao dịch | FT123456", "00000001", "VCB | Ngân hàng"]);
    expect(r.accountNumber).toBeNull();
  });

  it("AC3: a logo row alone is not the bank", () => {
    expect(parseReceipt(["-10.000đ", "momo | Thanh toán nhanh"]).bankName).toBeNull();
  });

  it("AC3: a real bank and account pair still works", () => {
    const r = parseReceipt(["-10.000đ", "Vietcombank", "0123456789"]);
    expect(r.bankName).toBe("Vietcombank");
    expect(r.accountNumber).toBe("0123456789");
  });
});

describe("#1084 d for đ", () => {
  it.each([
    ["-50.000d", 50000],
    ["2,320,000d", 2320000],
    ["50.000 d", 50000],
  ])("reads %s", (text, n) => {
    expect(extractCurrencyAmount(text)).toBe(n);
  });

  it.each(["qrc-0a0b0d", "QRABC_000d", "Ngân hàng d", "100d0"])("does not read %s", (text) => {
    expect(extractCurrencyAmount(text)).toBeNull();
  });
});

describe("#1084 label synonyms", () => {
  const base = ["-10.000đ", "Thời gian | 10:14 - 24/12/2026"];
  it.each(["Tin nhắn", "Lời nhắn", "Ghi chú", "Diễn giải"])("AC9: message label %s", (label) => {
    expect(parseReceipt([...base, `${label}: hello there`]).message).toBe("hello there");
    expect(parseReceipt([...base, `${label} | hello there`]).message).toBe("hello there");
  });
  it.each(["Cửa hàng", "Điểm bán", "Đơn vị thụ hưởng", "Nhà cung cấp"])("AC9: recipient label %s", (label) => {
    expect(parseReceipt([...base, `${label}: QUAN X`]).recipient).toBe("QUAN X");
    expect(parseReceipt([...base, `${label} | QUAN X`]).recipient).toBe("QUAN X");
  });
  it("AC9: Người nhận wins over Dịch vụ", () => {
    expect(parseReceipt([...base, "Người nhận | TRAN THI B", "Dịch vụ | QUAN X"]).recipient).toBe("TRAN THI B");
  });
});
