import { render, screen } from "@testing-library/react-native";

import type { TransactionRow } from "@/db/repositories";

jest.mock("@/theme/ThemeProvider", () => ({ useTheme: () => require("@/theme/tokens").tokensFor("light") }));

import { HistoryRow } from "../HistoryRow";

const txn = {
  id: "t1",
  type: "expense",
  amount: 55000,
  note: "PHO",
  source: "qr",
  money_source: "Tiền mặt",
  occurred_at: "2026-01-01T10:00:00.000Z",
} as unknown as TransactionRow;

describe("HistoryRow receipt flag", () => {
  it("shows 'có biên lai' when the transaction has a receipt", async () => {
    await render(<HistoryRow txn={txn} categoryName="Ăn uống" hasReceipt />);
    expect(screen.getByText("có biên lai")).toBeTruthy();
  });

  it("hides it otherwise", async () => {
    await render(<HistoryRow txn={txn} categoryName="Ăn uống" />);
    expect(screen.queryByText("có biên lai")).toBeNull();
  });

  it("group mode shows the payer in the subtitle and my share on the right", async () => {
    await render(
      <HistoryRow txn={txn} categoryName="Ăn uống" groupName="Đà Lạt" payerLabel="An trả" myShare={200000} />,
    );
    expect(screen.getByText("Đà Lạt · An trả")).toBeTruthy();
    expect(screen.getByText("phần bạn 200.000đ")).toBeTruthy();
  });

  it("shows the amount and my share in the expense currency (#874)", async () => {
    await render(
      <HistoryRow
        txn={{ ...txn, amount: 1250, currency: "USD" } as unknown as TransactionRow}
        categoryName="Ăn uống"
        groupName="New York"
        payerLabel="An trả"
        myShare={625}
      />,
    );
    expect(screen.getByText("12,50 USD")).toBeTruthy();
    expect(screen.getByText("phần bạn 6,25 USD")).toBeTruthy();
  });
});
