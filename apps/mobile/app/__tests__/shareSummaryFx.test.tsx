import { fireEvent, renderRouter, screen, waitFor, within } from "expo-router/testing-library";
import { StyleSheet } from "react-native";

import {
  createBankAccountRepository,
  createGroupExpenseRepository,
  createGroupRepository,
  createProfileRepository,
  createSettlementRepository,
} from "@/db/repositories";
import type { AnyDb } from "@/db/seed";
import { openTestDb } from "@/db/testing/testDb";
import { parseVietQr } from "@/lib/vietqr";
import { useThemeStore } from "@/stores/theme";
import { darkColors } from "@/theme/tokens";

jest.mock("@expo-google-fonts/inter", () => ({ useFonts: () => [true, null] }));
jest.mock("@/db/DatabaseProvider", () => ({
  DatabaseProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@/db/client", () => {
  const db = new Proxy({}, { get: (_t, key) => (global.__SHAREFX_TEST_DB__ as never)[key] });
  return { db };
});
jest.mock("@/hooks/useShareView", () => {
  const share = jest.fn();
  return {
    useShareView: () => ({ ref: { current: null }, sharing: false, share }),
    __share: share,
  };
});

declare global {
  var __SHAREFX_TEST_DB__: object;
}

const db = () => global.__SHAREFX_TEST_DB__ as AnyDb;
const shareMock = () => (jest.requireMock("@/hooks/useShareView") as { __share: jest.Mock }).__share;

beforeEach(() => {
  global.__SHAREFX_TEST_DB__ = openTestDb().db;
  useThemeStore.setState({ preference: "light", hydrated: true });
  shareMock().mockClear();
});

/** "New York" in USD, 1 USD = 26.000đ: Taxi 71,00 paid by Tôi (Tôi + Bình), Cà phê 20,00 paid by An (Tôi + An). */
async function newYork({ rate = 260_000_000 as number | null, equal = false } = {}) {
  await createProfileRepository(db()).setDisplayName("Hoàng");
  await createBankAccountRepository(db()).addAccount({
    bank_bin: "970407",
    account_no: "190345676789",
    account_name: "HOANG LE",
  });
  const group = await createGroupRepository(db()).createGroup({
    name: "New York",
    members: ["An", "Bình"],
    currency: "USD",
    exchange_rate: rate,
  });
  const [me, an, binh] = group.members.map((m) => m.id);
  const add = (payer: string, amount: number, ids: string[]) =>
    createGroupExpenseRepository(db()).createGroupExpense({
      groupId: group.id,
      amount,
      payerMemberId: payer,
      splitMode: "equal",
      shares: ids.map((memberId) => ({ memberId })),
      occurredAt: "2026-11-20T08:00:00Z",
    });
  if (equal) await add(me, 28_500, [me, an, binh]);
  else {
    await add(me, 7_100, [me, binh]);
    await add(an, 2_000, [me, an]);
  }
  return { group, me, an, binh };
}
async function open(id: string) {
  await renderRouter("./app", { initialUrl: `/group/share-summary?id=${id}` });
  await screen.findByTestId("summary-image");
}
const row = (id: string) => within(screen.getByTestId(`summary-image-row-${id}`));

describe("Gửi tổng kết of a foreign-currency group (#887)", () => {
  it("AC1/AC2: VND amount bold, original small, total with ≈, the rate once, share lines when shares differ", async () => {
    const { group, an, binh } = await newYork();
    await open(group.id);
    expect(screen.getByTestId("summary-image-total")).toHaveTextContent("91,00 USD");
    const image = within(screen.getByTestId("summary-image"));
    expect(image.getByText("≈ 2.366.000đ")).toBeTruthy();
    expect(image.getAllByText("1 USD = 26.000đ")).toHaveLength(1);
    expect(screen.getByTestId("summary-image-rate")).toHaveTextContent("1 USD = 26.000đ");
    expect(row(binh).getByText("923.000đ")).toBeTruthy();
    expect(screen.getByTestId(`summary-image-row-${binh}-original`)).toHaveTextContent("35,50 USD");
    expect(row(binh).getByText("Phải chịu 35,50 USD · ≈ 923.000đ")).toBeTruthy();
    expect(screen.getByTestId("summary-image-people")).toHaveTextContent("3 người");
    expect(row(an)).toBeTruthy();
  });

  it("AC2: equal shares are stated once in the header", async () => {
    const { group, binh } = await newYork({ equal: true });
    await open(group.id);
    expect(screen.getByTestId("summary-image-people")).toHaveTextContent("3 người · mỗi người 95,00 USD");
    expect(screen.getByTestId(`summary-image-row-${binh}-original`)).toHaveTextContent("95,00 USD");
    expect(row(binh).queryByText(/Phải chịu/)).toBeNull();
  });

  it("AC2: a partial payment shows Đã trả in VND and the remaining follows the VND rule", async () => {
    const { group, binh } = await newYork();
    await createSettlementRepository(db()).markPaid(group.id, binh, 300_000);
    await open(group.id);
    expect(row(binh).getByText("623.000đ")).toBeTruthy();
    // 623.000đ / 26.000 = 23,96 USD
    expect(screen.getByTestId(`summary-image-row-${binh}-original`)).toHaveTextContent("23,96 USD");
  });

  it("AC3: the switch shows the group QR without an amount, and off removes QR and account", async () => {
    const { group } = await newYork();
    await open(group.id);
    const parsed = parseVietQr(screen.getByTestId("qr-svg").props.value);
    expect(parsed).toMatchObject({ kind: "vietqr", account: "190345676789" });
    expect(parsed.kind === "vietqr" && parsed.amount).toBeFalsy();
    await fireEvent(screen.getByTestId("share-summary-with-qr"), "valueChange", false);
    await waitFor(() => expect(screen.queryByTestId("summary-image-qr")).toBeNull());
    expect(screen.queryByText("HOANG LE")).toBeNull();
    expect(screen.queryByText("1903 4567 6789")).toBeNull();
  });

  it("AC4: without a rate there is no image and no share button; Thêm tỷ giá opens Sửa nhóm", async () => {
    const { group } = await newYork({ rate: null });
    await renderRouter("./app", { initialUrl: `/group/share-summary?id=${group.id}` });
    await screen.findByTestId("share-summary-no-rate");
    expect(screen.queryByTestId("summary-image")).toBeNull();
    expect(screen.queryByTestId("share-summary-share")).toBeNull();
    await fireEvent.press(screen.getByTestId("share-summary-add-rate"));
    await screen.findByTestId("group-save");
  });

  it("AC5: Chia sẻ ảnh shares the picture", async () => {
    const { group } = await newYork();
    await open(group.id);
    await fireEvent.press(screen.getByTestId("share-summary-share"));
    expect(shareMock()).toHaveBeenCalledTimes(1);
  });

  it("AC5: renders with dark theme tokens", async () => {
    useThemeStore.setState({ preference: "dark", hydrated: true });
    const { group } = await newYork();
    await open(group.id);
    const card = StyleSheet.flatten(screen.getByTestId("summary-image-card").props.style);
    expect(card.backgroundColor).toBe(darkColors.surface);
  });
});
