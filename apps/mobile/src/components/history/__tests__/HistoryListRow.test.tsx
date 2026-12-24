import { render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import type { HistoryRowData } from "@/db/repositories";

jest.mock("@/theme/ThemeProvider", () => ({ useTheme: () => require("@/theme/tokens").tokensFor("light") }));

import { HistoryListRow } from "../HistoryListRow";
import type { RowPlace } from "../rowPlace";

const base = {
  id: "t1",
  type: "expense",
  amount: 55000,
  note: "Hoá đơn",
  source: "manual",
  occurred_at: "2026-01-01T10:00:00.000Z",
  hasReceipt: false,
  my_share: 27500,
  payerName: "",
  payerIsMe: true,
  groupName: "Nha tro",
} as unknown as HistoryRowData;

const noop = () => {};
const mount = (txn: HistoryRowData, place: RowPlace = "single") =>
  render(
    <HistoryListRow
      txn={txn}
      categoryName="Hoá đơn"
      reduceMotion
      place={place}
      onOpen={noop}
      onEdit={noop}
      onDelete={noop}
    />,
  );

describe("HistoryListRow (#805)", () => {
  it("a row I paid reads '<nhóm> · Tôi trả' although my stored name is empty", async () => {
    await mount(base);
    expect(screen.getByText("Nha tro · Tôi trả")).toBeTruthy();
    expect(screen.queryByText(/Hoá đơn · Nhóm/)).toBeNull();
  });

  it("a row paid by someone else names them", async () => {
    await mount({ ...base, payerIsMe: false, payerName: "An" });
    expect(screen.getByText("Nha tro · An trả")).toBeTruthy();
  });

  it.each(["single", "first", "middle", "last"] as RowPlace[])(
    "%s row: the card has no horizontal padding, the content wrapper carries the 16 dp",
    async (place) => {
      await mount(base, place);
      const card = StyleSheet.flatten(screen.getByTestId("history-row-anim-t1").props.style);
      expect(card.paddingHorizontal).toBeUndefined();
      const content = screen.getByTestId("history-row-content-t1");
      expect(StyleSheet.flatten(content.props.style)).toMatchObject({ paddingHorizontal: 16 });
    },
  );
});
