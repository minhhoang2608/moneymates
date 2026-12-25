import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { Keyboard } from "react-native";

import { RepositoriesProvider } from "@/db/RepositoriesProvider";
import { createCategoryRepository } from "@/db/repositories";
import type { AnyDb } from "@/db/seed";
import { openTestDb } from "@/db/testing/testDb";
import { useReceiptSheet } from "@/stores/receiptSheet";

import { ReceiptSheet } from "../ReceiptSheet";

jest.mock("@/db/client", () => ({ db: {} }));
jest.mock("expo-router", () => ({ router: { push: jest.fn() }, useRouter: () => ({ push: jest.fn() }) }));
jest.mock("@/theme/ThemeProvider", () => ({ useTheme: () => require("@/theme/tokens").tokensFor("light") }));
const mockSave = jest.fn();
jest.mock("@/lib/receipt/apply", () => ({ saveReceiptTransaction: (...a: unknown[]) => mockSave(...a) }));

async function open(editable: boolean, amountOnly = false) {
  const db = openTestDb().db as unknown as AnyDb;
  const food = (await createCategoryRepository(db).listByKind("expense")).find((c) => c.name === "Ăn uống");
  useReceiptSheet.setState({
    current: {
      draft: {
        source: "receipt",
        uri: "file:///r.jpg",
        amount: editable ? null : 55000,
        recipient: editable && !amountOnly ? "" : "QUAN PHO",
        note: editable && !amountOnly ? "" : "PHO",
        categoryId: food!.id,
        occurredAt: "2026-12-24T05:03:00.000Z",
      },
      parsed: {
        amount: editable ? null : 55000,
        recipient: editable && !amountOnly ? null : "QUAN PHO",
        accountNumber: null,
        bankName: null,
        message: editable && !amountOnly ? null : "PHO",
        paidAt: null,
        transactionId: null,
      },
      issuer: null,
    } as never,
  });
  await render(
    <RepositoriesProvider db={db}>
      <ReceiptSheet />
    </RepositoriesProvider>,
  );
  await waitFor(() => expect(screen.getByTestId("receipt-target-caption")).toHaveTextContent(/Ăn uống/));
}

beforeEach(() => jest.clearAllMocks());
afterEach(() => act(async () => useReceiptSheet.setState({ current: null })));

describe("ReceiptSheet keyboard keys", () => {
  it("AC1/AC6: amount and recipient show Tiếp, message closes the keyboard and does not save", async () => {
    const dismiss = jest.spyOn(Keyboard, "dismiss");
    await open(true);
    const amount = screen.getByTestId("receipt-amount-input");
    const recipient = screen.getByTestId("receipt-recipient-input");
    const message = screen.getByTestId("receipt-message-input");
    expect(amount.props.returnKeyType).toBe("next");
    expect(recipient.props.returnKeyType).toBe("next");
    expect(message.props.returnKeyType).toBe("done");
    expect(message.props.submitBehavior).toBe("blurAndSubmit");

    await fireEvent(amount, "submitEditing");
    expect(dismiss).not.toHaveBeenCalled();

    await fireEvent(message, "submitEditing");
    expect(dismiss).toHaveBeenCalledTimes(1);
    expect(mockSave).not.toHaveBeenCalled();
    expect(useReceiptSheet.getState().current).not.toBeNull();
  });

  it("AC1: with recipient and message already read, the amount is the last field", async () => {
    const dismiss = jest.spyOn(Keyboard, "dismiss");
    await open(true, true);
    const amount = screen.getByTestId("receipt-amount-input");
    expect(amount.props.returnKeyType).toBe("done");
    await fireEvent(amount, "submitEditing");
    expect(dismiss).toHaveBeenCalledTimes(1);
    expect(mockSave).not.toHaveBeenCalled();
  });
});
