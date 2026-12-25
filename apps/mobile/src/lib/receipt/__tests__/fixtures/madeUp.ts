import type { ParsedReceipt } from "../../rules";

type Expected = Partial<ParsedReceipt>;
export type MadeUpCase = { name: string; lines: string[]; expected: Expected };

// Every receipt here is invented (fake names and numbers); real layouts need a phone to check.
export const madeUp: MadeUpCase[] = [
  {
    name: "made-up Techcombank-style: currency first, Tới prefix, source block",
    lines: [
      "Chuyển tiền thành công",
      "VND 250,000",
      "Từ tài khoản",
      "NGUYEN VAN B",
      "Techcombank",
      "1903123456789",
      "Tới NGUYEN VAN A",
      "TPBank",
      "0123456789",
      "Nội dung: tien an trua",
      "Thời gian: 12:05:00 10/04/2026",
      "Phí giao dịch: 0 VND",
    ],
    expected: {
      amount: 250000,
      recipient: "NGUYEN VAN A",
      bankName: "TPBank",
      accountNumber: "0123456789",
      message: "tien an trua",
      paidAt: "2026-04-10T05:05:00.000Z",
    },
  },
  {
    name: "made-up TPBank-style: bank then account, label above value",
    lines: [
      "Giao dịch thành công",
      "Số tiền",
      "-120.000 VND",
      "Người nhận",
      "TRAN THI B",
      "Ngân hàng",
      "Vietcombank",
      "Số tài khoản",
      "0987654321",
      "Lời nhắn",
      "tien nha",
    ],
    expected: {
      amount: 120000,
      recipient: "TRAN THI B",
      bankName: "Vietcombank",
      accountNumber: "0987654321",
      message: "tien nha",
    },
  },
  {
    name: "made-up Vietcombank-style: label and value on one line",
    lines: [
      "Số tiền: 1.500.000 VND",
      "Tên người nhận: LE VAN C",
      "Tài khoản nhận: 0071000123456",
      "Ngân hàng nhận: Vietcombank",
      "Nội dung chuyển khoản: tra tien",
      "Ngày giờ giao dịch: 01/02/2026 08:00:00",
      "Mã giao dịch: FT26032123456789",
    ],
    expected: {
      amount: 1500000,
      recipient: "LE VAN C",
      bankName: "Vietcombank",
      accountNumber: "0071000123456",
      message: "tra tien",
      paidAt: "2026-02-01T01:00:00.000Z",
      transactionId: "FT26032123456789",
    },
  },
  {
    name: "made-up MB-style: no diacritics, account after bank on one line",
    lines: ["Chuyen khoan thanh cong", "300.000đ", "Den: PHAM VAN D", "MB Bank - 0334455667", "Noi dung: ca phe"],
    expected: {
      amount: 300000,
      recipient: "PHAM VAN D",
      bankName: "MB",
      accountNumber: "0334455667",
      message: "ca phe",
    },
  },
  {
    name: "made-up VietinBank-style: spaced bank name, fee and balance lines",
    lines: [
      "Số tiền chuyển",
      "+ 75.000 ₫",
      "Phí",
      "1.100 VND",
      "Số dư khả dụng",
      "5.250.000 VND",
      "Tên người thụ hưởng: HOANG THI E",
      "Ngân hàng thụ hưởng: Vietin Bank",
      "Số tài khoản: 1112223334",
    ],
    expected: { amount: 75000, recipient: "HOANG THI E", bankName: "VietinBank", accountNumber: "1112223334" },
  },
  {
    name: "made-up BIDV-style: full bank name",
    lines: [
      "Chuyển tiền thành công",
      "Số tiền giao dịch: 90.000 VND",
      "Người nhận: VU VAN F",
      "Ngân hàng: Ngân hàng TMCP Đầu tư và Phát triển Việt Nam",
      "STK: 2223334445",
    ],
    expected: { amount: 90000, recipient: "VU VAN F", bankName: "BIDV", accountNumber: "2223334445" },
  },
  {
    name: "made-up ACB-style: bank line above a bare account line",
    lines: ["Chuyển khoản thành công", "45.000 VND", "Đến DANG THI G", "ACB", "4445556667", "Nội dung: xem phim"],
    expected: {
      amount: 45000,
      recipient: "DANG THI G",
      bankName: "ACB",
      accountNumber: "4445556667",
      message: "xem phim",
    },
  },
  {
    name: "made-up MoMo-style: wallet as the bank",
    lines: ["Chuyển tiền thành công", "60.000đ", "Người nhận: BUI VAN H", "Ví MoMo", "0901234567", "Lời nhắn: tra no"],
    expected: {
      amount: 60000,
      recipient: "BUI VAN H",
      bankName: "MoMo",
      accountNumber: "0901234567",
      message: "tra no",
    },
  },
  {
    name: "made-up ZaloPay-style: Zalo Pay spelling",
    lines: ["Thanh toán thành công", "Số tiền: 35.000 VND", "Chuyển đến: CAO THI I", "Zalo Pay", "0912345678"],
    expected: { amount: 35000, recipient: "CAO THI I", bankName: "ZaloPay", accountNumber: "0912345678" },
  },
  {
    name: "made-up ambiguous: two names, two accounts, two amounts, unknown bank",
    lines: [
      "Người nhận: AAA BBB",
      "Người nhận: CCC DDD",
      "Số tiền: 10.000 VND",
      "Số tiền: 20.000 VND",
      "Số tài khoản: 1234567890",
      "Số tài khoản: 9876543210",
      "Ngân hàng: Ngan Hang Khong Co",
    ],
    expected: { amount: null, recipient: null, accountNumber: null, bankName: null },
  },
  {
    name: "made-up ambiguous: two unlabelled amounts and two bank/account pairs",
    lines: ["10.000 VND", "20.000 VND", "TPBank", "0123456789", "ACB", "9876543210"],
    expected: { amount: null, accountNumber: null, bankName: null },
  },
  {
    name: "made-up lone bank line: no account",
    lines: ["Techcombank", "50.000 VND", "Tới NGUYEN VAN A"],
    expected: { amount: 50000, recipient: "NGUYEN VAN A", accountNumber: null },
  },
];
