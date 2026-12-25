// Every name, number and id here is invented.
export type IssuerCase = { name: string; rows: string[]; issuer: string | null; bankName: string | null };

export const issuerCases: IssuerCase[] = [
  {
    name: "MoMo to MB: logo row names the wallet",
    issuer: "MoMo",
    bankName: "MB",
    rows: [
      "Giao dịch thành công",
      "Số tiền | 120.000 VND",
      "Người nhận | NGUYEN VAN A",
      "Ngân hàng | MB",
      "Số tài khoản | 0900000001",
      "Lời nhắn | tien an",
      "momo | Thanh toán nhanh chóng",
    ],
  },
  {
    name: "Sacombank to Agribank: source block",
    issuer: "Sacombank",
    bankName: "Agribank",
    rows: [
      "Chuyển tiền thành công",
      "VND 300,000",
      "Từ tài khoản",
      "LE VAN C",
      "Sacombank",
      "0600000002",
      "Tới TRAN THI D",
      "Agribank",
      "0900000003",
      "Nội dung: tien nha",
    ],
  },
  {
    name: "Techcombank to TPBank",
    issuer: "Techcombank",
    bankName: "TPBank",
    rows: [
      "Chuyển tiền thành công",
      "VND 250,000",
      "Từ tài khoản",
      "NGUYEN VAN B",
      "Techcombank",
      "1903000000001",
      "Tới NGUYEN VAN A",
      "TPBank",
      "0123456789",
      "Nội dung: tien an trua",
    ],
  },
  {
    name: "no issuer: only the recipient's bank is named",
    issuer: null,
    bankName: "TPBank",
    rows: ["55.000 VND", "QUAN PHO HOA", "TPBank - 0123456789", "PHO HOA BAN 12"],
  },
  {
    name: "a wallet named only in the message is not the issuer",
    issuer: null,
    bankName: "TPBank",
    rows: ["55.000 VND", "QUAN PHO HOA", "TPBank - 0123456789", "Nội dung: chuyen tien qua MoMo"],
  },
  {
    name: "two different non-receiving banks: not certain",
    issuer: null,
    bankName: "TPBank",
    rows: [
      "55.000 VND",
      "momo | Thanh toán nhanh",
      "NAM A BANK | Ngan Hang TMCP",
      "QUAN PHO HOA",
      "TPBank - 0123456789",
    ],
  },
  { name: "garbage", issuer: null, bankName: null, rows: ["asdf", "???", "12"] },
  { name: "empty", issuer: null, bankName: null, rows: [] },
];
