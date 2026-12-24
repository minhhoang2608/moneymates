import { render, screen } from "@testing-library/react-native";
import { Text } from "react-native";

import { BillItemsSheet } from "../BillItemsSheet";
import type { GroupMember } from "@/db/repositories";
import { VND, currencyOf } from "@/lib/currency";
import type { ItemForm } from "@/lib/bill/itemSplit";

jest.mock("@/theme/ThemeProvider", () => ({ useTheme: () => require("@/theme/tokens").tokensFor("light") }));

const members = [
  { id: "m1", displayName: "Tôi", isMe: true },
  { id: "m2", displayName: "An", isMe: false },
] as unknown as GroupMember[];

const USD = currencyOf("USD");
/** 1 USD = 26.000đ. */
const RATE = 260_000_000;

// Amounts are in cents: 20,00 USD.
const form: ItemForm = {
  items: [{ id: "i1", name: "Phở", amount: 2000, memberIds: null }],
  serviceFee: null,
  tax: null,
  discount: null,
};
const empty: ItemForm = { items: [], serviceFee: null, tax: null, discount: null };

function mount(props: { form?: ItemForm; amount?: number | null; currency?: typeof USD; rate?: number | null }) {
  return render(
    <BillItemsSheet
      visible
      amount={props.amount === undefined ? 2000 : props.amount}
      members={members}
      form={props.form ?? form}
      groupCard={<Text>Nhóm</Text>}
      currency={props.currency ?? USD}
      rateX10000={props.rate === undefined ? RATE : props.rate}
      onChange={jest.fn()}
      onUse={jest.fn()}
      onClose={jest.fn()}
    />,
  );
}

describe("BillItemsSheet with a rate (#878)", () => {
  it("shows ≈ VND under each share and the rate once with the total", async () => {
    await mount({});
    expect(screen.getByTestId("bill-share-m1-vnd").props.children).toBe("≈ 260.000đ");
    expect(screen.getByTestId("bill-share-m2-vnd").props.children).toBe("≈ 260.000đ");
    expect(screen.getAllByText("1 USD = 26.000đ")).toHaveLength(1);
    expect(screen.getByTestId("bill-items-rate").props.children).toBe("1 USD = 26.000đ");
    expect(screen.getByTestId("bill-items-total-vnd").props.children).toBe("≈ 520.000đ");
  });

  it("shows no ≈ lines without a rate", async () => {
    await mount({ rate: null });
    expect(screen.getByTestId("bill-share-m1")).toBeTruthy();
    expect(screen.queryByTestId("bill-share-m1-vnd")).toBeNull();
    expect(screen.queryByTestId("bill-items-rate")).toBeNull();
    expect(screen.queryByTestId("bill-items-total-vnd")).toBeNull();
  });

  it("shows no ≈ lines for a VND group", async () => {
    await mount({
      currency: VND,
      rate: RATE,
      form: { ...form, items: [{ ...form.items[0], amount: 100000 }] },
      amount: 100000,
    });
    expect(screen.queryByTestId("bill-share-m1-vnd")).toBeNull();
    expect(screen.queryByTestId("bill-items-rate")).toBeNull();
    expect(screen.queryByTestId("bill-items-total-vnd")).toBeNull();
  });

  it("shows – and no ≈ line before shares are computed", async () => {
    await mount({ form: empty, amount: null });
    expect(screen.getByTestId("bill-share-m1").props.children).toBe("–");
    expect(screen.queryByTestId("bill-share-m1-vnd")).toBeNull();
    expect(screen.queryByTestId("bill-items-rate")).toBeNull();
  });
});
