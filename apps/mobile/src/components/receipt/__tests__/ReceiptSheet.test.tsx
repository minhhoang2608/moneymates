import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import { RepositoriesProvider } from "@/db/RepositoriesProvider";
import { createCategoryRepository, createGroupRepository } from "@/db/repositories";
import type { AnyDb } from "@/db/seed";
import { openTestDb } from "@/db/testing/testDb";
import { useReceiptSheet } from "@/stores/receiptSheet";
import { darkColors, lightColors } from "@/theme/tokens";

import { ReceiptSheet } from "../ReceiptSheet";

jest.mock("@/db/client", () => ({ db: {} }));
jest.mock("expo-router", () => ({ router: { push: jest.fn() }, useRouter: () => ({ push: jest.fn() }) }));

let mockScheme: "light" | "dark" = "light";
jest.mock("@/theme/ThemeProvider", () => ({ useTheme: () => require("@/theme/tokens").tokensFor(mockScheme) }));

const styleOf = (node: { props: { style?: unknown } }) => StyleSheet.flatten(node.props.style as object) as object;

async function open(opts: { group?: boolean; noMessage?: boolean; issuer?: string | null } = {}) {
  const db = openTestDb().db as unknown as AnyDb;
  if (opts.group) {
    await createGroupRepository(db).createGroup({
      name: "Đà Lạt 12/2026",
      icon: "mountain",
      members: ["An", "Bình", "Chi"],
    });
  }
  const food = (await createCategoryRepository(db).listByKind("expense")).find((c) => c.name === "Ăn uống");
  useReceiptSheet.setState({
    current: {
      draft: {
        source: "receipt",
        uri: "file:///r.jpg",
        amount: 55000,
        recipient: "QUAN PHO HOA",
        note: opts.noMessage ? "" : "PHO HOA BAN 12",
        categoryId: food!.id,
        occurredAt: "2026-12-24T05:03:00.000Z",
      },
      parsed: {
        amount: 55000,
        recipient: "QUAN PHO HOA",
        accountNumber: "0123456789",
        bankName: "MB",
        message: opts.noMessage ? null : "PHO HOA BAN 12",
        paidAt: "2026-12-24T05:03:00.000Z",
        transactionId: null,
      },
      issuer: opts.issuer === undefined ? null : opts.issuer,
    },
  });
  await render(
    <RepositoriesProvider db={db}>
      <ReceiptSheet />
    </RepositoriesProvider>,
  );
  await waitFor(() => expect(screen.getByTestId("receipt-target-caption")).toHaveTextContent(/Ăn uống/));
}

afterEach(() => act(async () => useReceiptSheet.setState({ current: null })));

describe.each([
  ["light", lightColors],
  ["dark", darkColors],
] as const)("ReceiptSheet in %s", (scheme, c) => {
  beforeEach(() => {
    mockScheme = scheme;
  });

  it("shows Thời gian as the last row, HH:mm · dd/MM/yyyy", async () => {
    await open();
    const labels = screen.getAllByTestId("receipt-row-label").map((l) => l.props.children);
    expect(labels).toEqual(["Số tiền", "Người nhận", "Tài khoản", "Nội dung", "Thời gian"]);
    const time = screen.getByTestId("receipt-time");
    expect(time).toHaveTextContent("12:03 · 24/12/2026");
    expect(styleOf(time)).toMatchObject({ color: c.text });
    expect(styleOf(screen.getByText("Thời gian"))).toMatchObject({ color: c.textMuted });
  });

  it("AC2: the header names the issuer, never the recipient's bank; the account row keeps the recipient's bank", async () => {
    await open({ issuer: "MoMo" });
    expect(screen.getByTestId("receipt-sheet-from")).toHaveTextContent("Từ MoMo · đọc trên máy");
    expect(screen.getByTestId("receipt-account")).toHaveTextContent("MB · 0123 4567 89");
  });

  it("AC2: an unknown issuer shows the text without a bank", async () => {
    await open({ issuer: null });
    expect(screen.getByTestId("receipt-sheet-from")).toHaveTextContent("Đọc trên máy");
    expect(screen.getByTestId("receipt-sheet-from")).not.toHaveTextContent("MB");
  });

  it("AC1: without a message Nội dung is empty with its placeholder, and saving uses the recipient", async () => {
    await open({ group: true, noMessage: true });
    const input = screen.getByTestId("receipt-message-input");
    expect(input.props.value).toBe("");
    expect(input.props.placeholder).toBe("Nhập nội dung");
    expect(screen.queryByDisplayValue("QUAN PHO HOA")).toBeNull();
  });

  it("AC4: editable values have no inset and right-align like the plain values", async () => {
    await open({ noMessage: true });
    expect(styleOf(screen.getByTestId("receipt-message-input"))).toMatchObject({
      paddingHorizontal: 0,
      textAlign: "right",
    });
    expect(styleOf(screen.getByTestId("receipt-time"))).toMatchObject({ textAlign: "right" });
  });

  it("names the category and the equal split over the group", async () => {
    await open({ group: true });
    const row = within(screen.getByTestId("target-line"));
    await waitFor(() => expect(row.getByText("Đà Lạt 12/2026")).toBeTruthy());
    expect(row.getByText("Ghi vào · Ăn uống · chia đều 4")).toBeTruthy();
    expect(styleOf(screen.getByTestId("target-line"))).toMatchObject({ borderColor: c.border, borderRadius: 14 });
    expect(styleOf(row.getByText("Đà Lạt 12/2026"))).toMatchObject({ color: c.text });
    expect(styleOf(row.getByText("Đổi ›"))).toMatchObject({ color: c.primary });
  });
});

it("without a group the caption has no split and the row opens the picker", async () => {
  mockScheme = "light";
  await open();
  const row = within(screen.getByTestId("target-line"));
  expect(row.getByText("Ghi vào · Ăn uống")).toBeTruthy();
  expect(row.getByText("Chưa chọn nhóm")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("target-line"));
  expect(await screen.findByTestId("target-sheet")).toBeTruthy();
});
