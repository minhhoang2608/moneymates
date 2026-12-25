import type { ParsedReceipt } from "../../rules";

// Every name, number and id here is invented.
export type Case = { name: string; rows: string[]; expected: ParsedReceipt };

export const stripDiacritics = (s: string): string =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D");

export const namA: Case = {
  name: "Nam A Bank with logo text",
  expected: {
    amount: 5000000,
    recipient: "TRAN VAN B",
    bankName: "Techcombank",
    accountNumber: "0900000000",
    message: "CUA HANG D CHUYEN KHOAN",
    paidAt: "2026-12-24T04:10:00.000Z",
    transactionId: null,
  },
  rows: [
    "23:13 | 91",
    "Biên lai",
    "NAM A BANK",
    "Ngân hàng Đẹp - Dịch vụ Tốt",
    "GIAO DỊCH THÀNH CÔNG",
    "Loại giao dịch: Chuyển khoản nhanh NAPAS 247",
    "000DF00000000000_0000000000",
    "Thời gian giao dịch | 24/12/2026 | 11:10",
    "Tài khoản trích tiền | 00000****",
    "CUA HANG D",
    "NAM A BANK | Ngan Hang TMCP Nam A",
    "Tài khoản thụ hưởng | 0900000000",
    "TRAN VAN B",
    "TECHCOMBANK | Ngan hang TMCP Ky Thuong",
    "Số tiền | 5.000.000 VND",
    "Phí dịch vụ (+VAT) | 0 VND",
    "Tổng số tiền | 5.000.000 VND",
    "Nội dung | CUA HANG D CHUYEN",
    "KHOAN",
  ],
};

export const momoShop: Case = {
  name: "MoMo payment to a shop",
  expected: {
    amount: 50000,
    recipient: "QUAN CA PHE",
    bankName: null,
    accountNumber: null,
    message: "Thanh toan QRABC_000000000001",
    paidAt: "2026-12-24T03:14:00.000Z",
    transactionId: "100000000001",
  },
  rows: [
    "Biên nhận giao dịch",
    "THANH TOÁN QUAN CA PHE",
    "-50.000đ",
    "Trạng thái | Thành công",
    "Thời gian | 10:14 - 24/12/2026",
    "Mã giao dịch | 100000000001",
    "Tài khoản/thẻ | Quỹ ăn uống",
    "Tổng phí | Miễn phí",
    "Dịch vụ | QUAN CA PHE",
    "Nội dung | Thanh toan QRABC",
    "_000000000001",
    "Mã đơn hàng | QRABC_0000",
    "00000001",
    "momo | Thanh toán nhanh chóng, an toàn bảo mật",
    "mobile money",
  ],
};

export const momoTransfer: Case = {
  name: "MoMo transfer to a bank account",
  expected: {
    amount: 120000,
    recipient: "TRAN THI B",
    bankName: "MB",
    accountNumber: "0900000001",
    message: "PHAM VAN C chuyen tien qua MoMo",
    paidAt: "2026-12-10T11:30:00.000Z",
    transactionId: "100000000002",
  },
  rows: [
    "Chi Tiết Giao Dịch",
    "THANH TOÁN CHO TRAN THI",
    "B (MBBANK)",
    "-120.000đ",
    "Trạng thái | Thành công",
    "Thời gian | 18:30 - 10/12/2026",
    "Mã giao dịch | 100000000002",
    "Tài khoản/thẻ | Quỹ ăn uống",
    "Tổng | Miễn phí",
    "Danh mục | Ẩn khỏi báo cáo",
    "Số thẻ/TK | 0900000001",
    "Ngân hàng | Ngân hàng TMCP Quân Đội",
    "Người nhận | TRAN THI B",
    "Số tiền | 120.000đ",
    "Tin nhắn | PHAM VAN C chuyen tien",
    "qua MoMo",
    "Lưu người nhận để tìm lại nhanh hơn vào | Lưu",
    "lần sau.",
    "Quản lý giao dịch",
    "Liên hệ CSKH | Chuyển lại",
  ],
};

export const momoOrder: Case = {
  name: "MoMo payment to a shop with order details",
  expected: {
    amount: 35000,
    recipient: "BANH MI ABC",
    bankName: null,
    accountNumber: null,
    message: "Pham Van C Thanh toán cho BANH MI ABC",
    paidAt: "2026-12-11T05:20:00.000Z",
    transactionId: "100000000003",
  },
  rows: [
    "Chi Tiết Giao Dịch",
    "BANH MI ABC",
    "-35.000đ",
    "Trạng thái | Thành công",
    "Thời gian | 12:20 - 11/12/2026",
    "Mã giao dịch | 100000000003",
    "Tài khoản/thẻ | Quỹ ăn uống",
    "Tổng | Miễn phí",
    "Thưởng xu | +4 Xu",
    "Danh mục | Ẩn khỏi báo cáo",
    "Thông tin đơn hàng",
    "Cửa hàng | BANH MI ABC",
    "Địa chỉ | 1, Đường Số 1, Phường A,",
    "Thành phố B",
    "Nội dung | Pham Van C Thanh toán cho",
    "BANH MI ABC",
    "Mã đơn hàng | qrc-MOMO0000000000000-000",
    "0a0b0-00a0-00a0-a000-0000a0",
    "000a00",
    "Quản lý giao dịch",
    "Tính vào chi tiêu",
    "Liên hệ CSKH | Giao dịch mới",
  ],
};

export const all: Case[] = [namA, momoShop, momoTransfer, momoOrder];
