import { parseReceipt } from "../parseReceipt";
import { extractPaidAt } from "../fields";
import { findBankInText } from "../bankNames";
import { otherLayouts, samples } from "./fixtures/generalLayouts";

describe("AC2: the same fields from every input form", () => {
  const cases = samples.flatMap((s) =>
    (["rows", "oneLine", "columns"] as const).map((form) => [`${s.name} (${form})`, s[form], s.expected] as const),
  );
  it.each(cases)("%s", (_n, lines, expected) => {
    expect(parseReceipt([...lines])).toEqual(expected);
  });
});

describe("AC1: single gaps", () => {
  it("reads Người thụ hưởng nhận(đ) as the amount, not the recipient", () => {
    const r = parseReceipt(["Người thụ hưởng nhận(đ): 2,320,000"]);
    expect(r.amount).toBe(2320000);
    expect(r.recipient).toBeNull();
  });
  it("reads Diễn giải as the message", () => {
    expect(parseReceipt(["Diễn giải: tien an"]).message).toBe("tien an");
  });
  it.each([
    ["10:14 - 24/12/2026", "2026-12-24T03:14:00.000Z"],
    ["24/12/2026 | 11:10", "2026-12-24T04:10:00.000Z"],
    ["10:47:22 22/12/2026", "2026-12-22T03:47:22.000Z"],
  ])("reads the time %s", (text, iso) => {
    expect(extractPaidAt(text)).toBe(iso);
  });
  it.each(["Tài khoản trích tiền", "Số tài khoản chuyển", "Tài khoản/thẻ"])("%s is a sender label", (label) => {
    const r = parseReceipt([`${label}: 000000000011`, "Ngân hàng: Sacombank", "Số tiền: 10.000 VND"]);
    expect(r.accountNumber).toBeNull();
    expect(r.bankName).toBeNull();
  });
  it("resolves Ky Thuong to Techcombank", () => {
    expect(findBankInText("Ngan hang TMCP Ky Thuong")?.shortName).toBe("Techcombank");
  });
  it("joins a wrapped message", () => {
    expect(parseReceipt(["Nội dung: CUA HANG D CHUYEN", "KHOAN"]).message).toBe("CUA HANG D CHUYEN KHOAN");
  });
  it("reads Label value without a colon", () => {
    const r = parseReceipt([
      "Thời gian 10:14 - 24/12/2026",
      "Mã giao dịch 100000000001",
      "Số tài khoản 1111111111111",
      "Ngân hàng Agribank",
      "Nội dung tien an",
    ]);
    expect(r).toMatchObject({
      paidAt: "2026-12-24T03:14:00.000Z",
      transactionId: "100000000001",
      accountNumber: "1111111111111",
      bankName: "Agribank",
      message: "tien an",
    });
  });
  it("never takes a label as another label's value", () => {
    expect(parseReceipt(["Nội dung", "Mã đơn hàng", "QRABC_1"]).message).toBeNull();
  });
});

describe("AC3: other layouts", () => {
  it.each(otherLayouts.map((l) => [l.name, l] as const))("%s", (_n, l) => {
    expect(parseReceipt(l.lines)).toEqual(l.expected);
  });
});

describe("AC4: the sender is never the recipient", () => {
  it("leaves the recipient empty when only the sender is printed", () => {
    const r = parseReceipt([
      "Tài khoản trích tiền",
      "00000****",
      "CUA HANG D",
      "Ngan Hang TMCP Nam A",
      "Số tiền: 10.000 VND",
    ]);
    expect(r).toMatchObject({ amount: 10000, recipient: null, bankName: null, accountNumber: null });
  });
  it("leaves the recipient empty when two names disagree", () => {
    expect(parseReceipt(["Người nhận: TRAN THI B", "Tên người nhận: LE VAN C"]).recipient).toBeNull();
  });
});
