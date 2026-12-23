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

async function open(opts: { group?: boolean } = {}) {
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
        note: "PHO HOA BAN 12",
        categoryId: food!.id,
        occurredAt: "2026-12-24T05:03:00.000Z",
      },
      parsed: {
        amount: 55000,
        recipient: "QUAN PHO HOA",
        accountNumber: "0123456789",
        bankName: "TPBank",
        message: "PHO HOA BAN 12",
        paidAt: "2026-12-24T05:03:00.000Z",
        transactionId: null,
      },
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
