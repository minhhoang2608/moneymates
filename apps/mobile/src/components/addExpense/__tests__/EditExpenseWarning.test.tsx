import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import { AddExpenseSheet } from "../AddExpenseSheet";
import { RepositoriesProvider } from "@/db/RepositoriesProvider";
import {
  createGroupExpenseRepository,
  createGroupRepository,
  createSettlementRepository,
  createTransactionRepository,
} from "@/db/repositories";
import type { AnyDb } from "@/db/seed";
import { openTestDb } from "@/db/testing/testDb";
import { useAddExpenseDraft } from "@/stores/addExpenseDraft";
import { useToast } from "@/stores/toast";
import { catId } from "@/testing/repoTestUtils";
import { tokensFor } from "@/theme/tokens";

let mockScheme: "light" | "dark" = "light";
jest.mock("@/theme/ThemeProvider", () => ({ useTheme: () => require("@/theme/tokens").tokensFor(mockScheme) }));
jest.setTimeout(20000);

beforeEach(() => {
  mockScheme = "light";
  useAddExpenseDraft.getState().reset();
  useToast.getState().hide();
});

const POPUP = "expense-edit-popup";

/** "Khách sạn" 2.400.000đ paid by me, split equally among 4. `paid` = who already paid me, and how much. */
async function openEdit(paid: Record<string, number>) {
  const { db } = openTestDb();
  const adb = db as unknown as AnyDb;
  const groups = createGroupRepository(adb);
  const { id: groupId } = await groups.createGroup({ name: "Đà Lạt", members: ["An", "Bình", "Chi"] });
  const { members } = await groups.getGroup(groupId);
  const me = members.find((m) => m.isMe)!.id;
  const idOf = (name: string) => (name === "Tôi" ? me : members.find((m) => m.displayName === name)!.id);
  const row = await createGroupExpenseRepository(adb).createGroupExpense({
    groupId,
    amount: 2_400_000,
    payerMemberId: me,
    splitMode: "equal",
    shares: members.map((m) => ({ memberId: m.id })),
    occurredAt: "2026-11-05T03:00:00Z",
    categoryId: catId("Lưu trú"),
    note: "Khách sạn",
  });
  const settlements = createSettlementRepository(adb);
  for (const [name, amount] of Object.entries(paid)) await settlements.markPaid(groupId, idOf(name), amount);
  const onClose = jest.fn();
  await render(
    <RepositoriesProvider db={db}>
      <AddExpenseSheet expenseId={row.id} onClose={onClose} />
    </RepositoriesProvider>,
  );
  await screen.findByTestId("add-expense-sheet");
  await waitFor(() => expect(screen.getAllByTestId(/^payer-/).length).toBeGreaterThan(1));
  const amountInDb = async () => (await createTransactionRepository(db).getById(row.id))!.amount;
  const payments = async (name: string) =>
    (await settlements.listPayments(groupId, idOf(name))).map((p) => ({ id: p.id, amount: p.amount }));
  return { onClose, idOf, amountInDb, payments };
}

const typeAmount = (text: string) => fireEvent.changeText(screen.getByTestId("amount-input"), text);
const saveEdit = () => fireEvent.press(screen.getByTestId("save-button"));

describe("warning before an edit changes a paid balance (#689)", () => {
  it("AC1, AC3: asks first; Huỷ keeps the form and the database, Lưu lại saves", async () => {
    const { onClose, amountInDb, payments } = await openEdit({ An: 150_000 });
    const before = await payments("An");
    await typeAmount("400000");
    await saveEdit();
    await screen.findByTestId(POPUP);
    expect(screen.getByText("An đã trả bạn 150.000đ. Sau khi sửa, bạn sẽ cần trả lại An 50.000đ.")).toBeTruthy();
    expect(screen.getByText("Đà Lạt · Tôi trả")).toBeTruthy();
    expect(screen.getByTestId(`${POPUP}-amount`)).toHaveTextContent("400.000đ");
    expect(await amountInDb()).toBe(2_400_000);

    await fireEvent.press(screen.getByTestId(`${POPUP}-cancel`));
    expect(onClose).not.toHaveBeenCalled();
    expect(await amountInDb()).toBe(2_400_000);
    expect(useAddExpenseDraft.getState().amountVnd).toBe(400_000);

    await saveEdit();
    await fireEvent.press(await screen.findByTestId(`${POPUP}-confirm`));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(useToast.getState().text).toBe("Đã lưu thay đổi");
    expect(await amountInDb()).toBe(400_000);
    expect(before).toHaveLength(1);
    expect(await payments("An")).toEqual(before);
  });

  it.each([
    ["2000000", "An sẽ cần trả bạn thêm 350.000đ"],
    ["600000", "bạn và An không còn nợ nhau"],
  ])("AC2: also asks when the direction stays the same (%s)", async (amount, after) => {
    await openEdit({ An: 150_000 });
    await typeAmount(amount);
    await saveEdit();
    await screen.findByTestId(POPUP);
    expect(screen.getByText(`An đã trả bạn 150.000đ. Sau khi sửa, ${after}.`)).toBeTruthy();
  });

  it("AC4: saves at once when nobody paid", async () => {
    const { onClose, amountInDb } = await openEdit({});
    await typeAmount("400000");
    await saveEdit();
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(screen.queryByTestId(POPUP)).toBeNull();
    expect(await amountInDb()).toBe(400_000);
  });

  it("AC4: saves at once when only the name changes, and a double tap saves once", async () => {
    const { onClose } = await openEdit({ An: 150_000 });
    await fireEvent.changeText(screen.getByTestId("note-input"), "Khách sạn Đà Lạt");
    const { onClick } = screen.getByTestId("save-button").props;
    const tap = { nativeEvent: {}, persist: () => {}, stopPropagation: () => {} };
    await act(async () => {
      onClick(tap);
      onClick(tap);
    });
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId(POPUP)).toBeNull();
  });

  it("AC5: a new payer asks only about the member it changes", async () => {
    const { idOf } = await openEdit({ An: 150_000, Bình: 600_000 });
    await fireEvent.press(screen.getByTestId(`payer-${idOf("An")}`));
    await saveEdit();
    await screen.findByTestId(POPUP);
    expect(screen.getByText("Đà Lạt · An trả")).toBeTruthy();
    // An now paid 2.400.000đ and 150.000đ, and owes 600.000đ. Bình still owes nothing.
    expect(screen.getAllByTestId(`${POPUP}-warning`)).toHaveLength(1);
    expect(screen.getByText("An đã trả bạn 150.000đ. Sau khi sửa, bạn sẽ cần trả lại An 1.950.000đ.")).toBeTruthy();
  });

  it("AC5: a new split asks, with one line for each member who paid", async () => {
    const { idOf } = await openEdit({ An: 150_000, Bình: 600_000 });
    await fireEvent.press(screen.getByTestId("split-row"));
    await fireEvent.press(await screen.findByTestId(`member-tick-${idOf("Chi")}`));
    await fireEvent.press(screen.getByTestId("split-sheet-done"));
    await saveEdit();
    await screen.findByTestId(POPUP);
    // 2.400.000đ among 3: 800.000đ each instead of 600.000đ.
    expect(screen.getAllByTestId(`${POPUP}-warning`)).toHaveLength(2);
    expect(screen.getByText("An đã trả bạn 150.000đ. Sau khi sửa, An sẽ cần trả bạn thêm 650.000đ.")).toBeTruthy();
    expect(screen.getByText("Bình đã trả bạn 600.000đ. Sau khi sửa, Bình sẽ cần trả bạn thêm 200.000đ.")).toBeTruthy();
  });

  it.each(["light", "dark"] as const)("AC6: warning colours and a confirm button that is not red, %s", async (s) => {
    mockScheme = s;
    const { colors } = tokensFor(s);
    await openEdit({ An: 150_000 });
    await typeAmount("400000");
    await saveEdit();
    await screen.findByTestId(POPUP);
    const style = (id: string) => StyleSheet.flatten(screen.getByTestId(id).props.style);
    expect(style(`${POPUP}-warning`).backgroundColor).toBe(colors.warningBg);
    expect(StyleSheet.flatten(screen.getByText(/^An đã trả/).props.style).color).toBe(colors.warningText);
    expect(style(`${POPUP}-confirm`).backgroundColor).toBeUndefined();
  });
});
