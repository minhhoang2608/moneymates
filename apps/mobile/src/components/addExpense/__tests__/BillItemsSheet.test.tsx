import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { Keyboard, StyleSheet, TextInput } from "react-native";

import { AddExpenseSheet } from "../AddExpenseSheet";
import type { ParseBillResponse } from "@/api/parseBill";
import { RepositoriesProvider } from "@/db/RepositoriesProvider";
import { createGroupExpenseRepository, createGroupRepository } from "@/db/repositories";
import { transactions } from "@/db/schema";
import type { AnyDb } from "@/db/seed";
import { openTestDb } from "@/db/testing/testDb";
import { useAddExpenseDraft } from "@/stores/addExpenseDraft";
import { catId } from "@/testing/repoTestUtils";
import { tokensFor } from "@/theme/tokens";

import fixture from "../../../../e2e/fixtures/bill.json";

let mockScheme: "light" | "dark" = "light";
jest.mock("@/theme/ThemeProvider", () => ({ useTheme: () => require("@/theme/tokens").tokensFor(mockScheme) }));
jest.mock("@/lib/photoPicker", () => ({ persistAttachment: (uri: string) => uri }));
jest.setTimeout(20000);

const BILL = fixture.response as ParseBillResponse;

beforeEach(() => {
  mockScheme = "light";
  useAddExpenseDraft.getState().reset();
});

async function openDb() {
  const { db } = openTestDb();
  const adb = db as unknown as AnyDb;
  const groups = createGroupRepository(adb);
  const { id } = await groups.createGroup({ name: "Đà Lạt 12/2026", members: ["An", "Bình", "Chi"] });
  const members = (await groups.getGroup(id)).members;
  const other = await groups.createGroup({ name: "Nhóm khác", members: ["Dũng"] });
  return { db, groups, other, expenses: createGroupExpenseRepository(adb), groupId: id, ids: members.map((m) => m.id) };
}
type Ctx = Awaited<ReturnType<typeof openDb>>;

async function mount({ db, groupId }: Ctx, expenseId?: string) {
  const onClose = jest.fn();
  await render(
    <RepositoriesProvider db={db}>
      <AddExpenseSheet groupId={groupId} expenseId={expenseId} onClose={onClose} />
    </RepositoriesProvider>,
  );
  await waitFor(() => expect(screen.getAllByTestId(/^payer-/).length).toBeGreaterThan(4));
  return onClose;
}

const press = (id: string) => fireEvent.press(screen.getByTestId(id));
const type = (id: string, text: string) => fireEvent.changeText(screen.getByTestId(id), text);
const off = (id: string) => screen.getByTestId(id).props.accessibilityState.disabled as boolean;
const checked = (item: number) =>
  [0, 1, 2, 3].map((m) => screen.getByTestId(`bill-item-${item}-member-${m}`).props.accessibilityState.checked);
const style = (id: string) => StyleSheet.flatten(screen.getByTestId(id).props.style);

/** The form after a bill was read, with "Chia theo món" open. */
async function openItems(bill: Partial<ParseBillResponse> = {}) {
  const ctx = await openDb();
  const onClose = await mount(ctx);
  await act(async () =>
    useAddExpenseDraft.getState().applyBill("file:///bill.jpg", { ...BILL, ...bill }, catId("Ăn uống")),
  );
  await press("bill-items-button");
  return { ...ctx, onClose };
}

/** Who had what in the design. */
async function pickPeople() {
  for (const m of [2, 3]) await press(`bill-item-0-member-${m}`);
  for (const m of [0, 1]) await press(`bill-item-1-member-${m}`);
}

const shown = (ids: string[]) => ids.map((id) => screen.getByTestId(`bill-share-${id}`).props.children);

async function saved({ db, expenses }: Ctx) {
  const [row] = await db.select().from(transactions);
  const shares = await expenses.getShares(row.id);
  return {
    row,
    bill: await expenses.getBill(row.id),
    amountOf: (id: string) => shares.find((s) => s.member_id === id)?.amount,
  };
}

/** An expense already split by item. */
async function openSaved() {
  const ctx = await openDb();
  const [me, an, binh, chi] = ctx.ids;
  const row = await ctx.expenses.createGroupExpense({
    groupId: ctx.groupId,
    amount: 100_000,
    payerMemberId: me,
    splitMode: "amount",
    shares: [
      { memberId: me, amount: 80_000 },
      { memberId: an, amount: 20_000 },
    ],
    bill: {
      items: [
        { name: "Phở", amount: 60_000, memberIds: [me] },
        { name: "Trà đá", amount: 40_000, memberIds: [me, an] },
      ],
    },
    occurredAt: "2026-11-05T03:00:00Z",
    categoryId: catId("Ăn uống"),
    note: "Ăn trưa",
  });
  const onClose = await mount(ctx, row.id);
  return { ...ctx, onClose, id: row.id, me, an, binh, chi };
}

describe("Chia theo món", () => {
  it("AC1: the 345.000đ bill gives the shares of the design and is saved as a split by amount", async () => {
    const ctx = await openItems();
    expect(screen.getByTestId("bill-item-name-0").props.value).toBe("Bánh căn hải sản");
    expect(screen.getByTestId("bill-item-price-0").props.value).toBe("120.000đ");
    expect(screen.getByTestId("bill-fee-input-serviceFee").props.value).toBe("15.000đ");
    expect(checked(0)).toEqual([true, true, true, true]);

    await pickPeople();
    expect(shown(ctx.ids)).toEqual(["94.091đ", "94.091đ", "78.409đ", "78.409đ"]);
    expect(screen.getByTestId("bill-items-use")).toHaveTextContent("Dùng cách chia này · 345.000đ");
    await press("bill-items-use");
    expect(screen.queryByTestId("bill-items-sheet")).toBeNull();
    expect(screen.getByTestId("split-summary")).toHaveTextContent("Theo món · 4 người");

    await press("save-button");
    await waitFor(() => expect(ctx.onClose).toHaveBeenCalledTimes(1));
    const { row, bill, amountOf } = await saved(ctx);
    expect(row).toMatchObject({ amount: 345_000, split_mode: "amount", source: "bill" });
    expect(ctx.ids.map(amountOf)).toEqual([94_091, 94_091, 78_409, 78_409]);
    expect(bill).toMatchObject({ serviceFee: 15_000, tax: 0, discount: 0 });
    expect(bill!.items.map((it) => [it.name, it.memberIds.length])).toEqual([
      ["Bánh căn hải sản", 2],
      ["Bánh căn trứng", 2],
      ["Xíu mại, 4 phần", 4],
      ["Nước uống", 4],
    ]);
  });

  it("AC2: an item with nobody is highlighted and can't be used", async () => {
    await openItems();
    for (const m of [0, 1, 2, 3]) await press(`bill-item-1-member-${m}`);
    expect(style("bill-item-1").backgroundColor).toBe(tokensFor("light").colors.warningBg);
    expect(style("bill-item-0").backgroundColor).toBeUndefined();
    expect(screen.getByTestId("bill-item-nobody-1")).toHaveTextContent("Chọn ít nhất một người");
    expect(off("bill-items-use")).toBe(true);
    await press("bill-item-1-member-2");
    expect(screen.queryByTestId("bill-item-nobody-1")).toBeNull();
    expect(off("bill-items-use")).toBe(false);
  });

  it("AC3: items of 355.000đ show the 10.000đ difference and block saving", async () => {
    await openItems();
    await fireEvent(screen.getByTestId("bill-item-price-0"), "focus");
    expect(screen.getByTestId("bill-item-price-0").props.value).toBe("120000");
    await type("bill-item-price-0", "130k");
    await fireEvent(screen.getByTestId("bill-item-price-0"), "blur");
    expect(screen.getByTestId("bill-item-price-0").props.value).toBe("130.000đ");
    expect(screen.getByTestId("bill-items-problem")).toHaveTextContent("Các món dư 10.000đ so với tổng 345.000đ");
    expect(off("bill-items-use")).toBe(true);
    await type("bill-item-price-0", "100.000");
    expect(screen.getByTestId("bill-items-problem")).toHaveTextContent(
      "Các món còn thiếu 20.000đ so với tổng 345.000đ",
    );
    await type("bill-item-price-0", "abc");
    expect(screen.getByTestId("bill-items-problem")).toHaveTextContent("Nhập giá cho mọi món");
    await type("bill-item-price-0", "120000");
    expect(screen.queryByTestId("bill-items-problem")).toBeNull();
    expect(off("bill-items-use")).toBe(false);
  });

  it("AC3: the unused items don't stop the ordinary save, a changed amount of a used split does", async () => {
    await openItems();
    await press("bill-items-use");
    await type("amount-input", "355000");
    expect(screen.getByTestId("split-problem")).toHaveTextContent("Còn thiếu 10.000đ");
    expect(off("save-button")).toBe(true);
    await press("split-row");
    expect(screen.getByTestId("bill-items-problem")).toHaveTextContent(
      "Các món còn thiếu 10.000đ so với tổng 355.000đ",
    );
    await type("bill-item-price-3", "70k");
    await press("bill-items-use");
    expect(off("save-button")).toBe(false);
  });

  it("AC4: a saved split by item opens with its items and people, and can be edited", async () => {
    const { ids, me, an, binh, onClose, id, expenses } = await openSaved();
    expect(screen.getByTestId("split-summary")).toHaveTextContent("Theo món · 2 người");
    await press("split-row");
    expect(screen.getByTestId("bill-item-name-1").props.value).toBe("Trà đá");
    expect([checked(0), checked(1)]).toEqual([
      [true, false, false, false],
      [true, true, false, false],
    ]);
    expect(shown(ids)).toEqual(["80.000đ", "20.000đ", "0đ", "0đ"]);

    await type("bill-item-name-1", "Trà tắc");
    await press("bill-item-0-member-2");
    await press("bill-items-use");
    await press("save-button");
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    const bill = await expenses.getBill(id);
    expect(bill!.items.map((it) => [it.name, it.memberIds])).toEqual([
      ["Phở", [me, binh]],
      ["Trà tắc", [me, an]],
    ]);
  });

  it("AC4: closing without using undoes the edits, and an edit elsewhere keeps the items", async () => {
    const { onClose, id, expenses } = await openSaved();
    await press("split-row");
    await press("bill-item-0-member-3");
    await press("bill-items-close");
    await press("split-row");
    expect(checked(0)).toEqual([true, false, false, false]);
    await press("bill-items-close");
    await type("note-input", "Ăn trưa thứ hai");
    await press("save-button");
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect((await expenses.getBill(id))!.items).toHaveLength(2);
  });

  it("AC4: Bỏ chia theo món goes back to an equal split and removes the items", async () => {
    const { onClose, id, expenses } = await openSaved();
    await press("split-row");
    await press("bill-items-stop");
    expect(screen.getByTestId("split-summary")).toHaveTextContent("Đều 4 người · 25.000đ");
    await press("save-button");
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(await expenses.getBill(id)).toBeNull();
  });

  it("AC5: a 20.000đ discount is taken off and the shares equal the total", async () => {
    const ctx = await openItems({ amount: 325_000, discount: 20_000 });
    expect(screen.getByTestId("bill-fee-discount")).toHaveTextContent(/Giảm giá −/);
    await pickPeople();
    await press("bill-items-use");
    await press("save-button");
    await waitFor(() => expect(ctx.onClose).toHaveBeenCalledTimes(1));
    const { row, bill, amountOf } = await saved(ctx);
    expect([row.amount, bill!.discount]).toEqual([325_000, 20_000]);
    expect(ctx.ids.reduce((sum, id) => sum + amountOf(id)!, 0)).toBe(325_000);
  });

  it("a bill without items or total can be typed by hand, and the items set the amount", async () => {
    await openItems({ amount: null, items: [], service_fee: null });
    expect(screen.getByTestId("bill-items-empty")).toBeTruthy();
    expect(off("bill-items-use")).toBe(true);
    await press("bill-item-add");
    await type("bill-item-name-0", "Lẩu");
    await type("bill-item-price-0", "300k");
    await press("bill-item-add");
    expect(screen.queryByTestId("bill-item-remove-0")).toBeNull();
    await press("bill-item-remove-1");
    await press("bill-items-use");
    expect(screen.getByTestId("amount-input").props.value).toBe("300000");
    expect(off("save-button")).toBe(false);
  });

  it("#850: name and price keys go on to the next field; the last price only closes the keyboard", async () => {
    const dismiss = jest.spyOn(Keyboard, "dismiss").mockImplementation(() => {});
    await openItems();
    const key = (id: string) => screen.getByTestId(id).props.returnKeyType;
    expect(key("bill-item-name-0")).toBe("next");
    expect(key("bill-item-price-0")).toBe("next");
    const last = screen.getAllByTestId(/^bill-item-price-/).length - 1;
    expect(key(`bill-item-name-${last}`)).toBe("next");
    expect(key(`bill-item-price-${last}`)).toBe("done");
    expect(key("bill-fee-input-serviceFee")).toBe("done");
    const focused: string[] = [];
    const proto = TextInput.prototype as unknown as { focus?: () => void };
    const before = proto.focus;
    proto.focus = function (this: { props: { testID: string } }) {
      focused.push(this.props.testID);
    };
    await fireEvent(screen.getByTestId("bill-item-name-0"), "submitEditing");
    await fireEvent(screen.getByTestId("bill-item-price-0"), "submitEditing");
    proto.focus = before;
    expect(focused).toEqual(["bill-item-price-0", "bill-item-name-1"]);
    const lastPrice = screen.getByTestId(`bill-item-price-${last}`);
    await fireEvent(lastPrice, "submitEditing");
    expect(dismiss).toHaveBeenCalled();
    expect(screen.getByTestId("bill-items-sheet")).toBeTruthy();
    expect(screen.queryByTestId("bill-items-summary")).toBeNull(); // "Dùng cách chia này" stays button-only
    dismiss.mockRestore();
  });

  it("keeps unused edits while the form is open", async () => {
    await openItems();
    await pickPeople();
    await press("bill-items-close");
    expect(screen.getByTestId("split-summary")).toHaveTextContent("Đều 4 người · 86.250đ");
    await press("bill-items-button");
    expect(checked(0)).toEqual([true, true, false, false]);
  });

  it("another group picked in the sheet starts over with its own people", async () => {
    const { other } = await openItems();
    await pickPeople();
    await press("bill-items-use");
    await press("bill-items-button");
    await fireEvent.press(within(screen.getByTestId("bill-items-sheet")).getByTestId("group-card"));
    await press(`target-row-${other.id}`);
    await waitFor(() => expect(screen.queryByTestId("bill-item-0-member-2")).toBeNull());
    const on = (m: number) => screen.getByTestId(`bill-item-0-member-${m}`).props.accessibilityState.checked;
    await waitFor(() => expect([on(0), on(1)]).toEqual([true, true]));
    await press("bill-items-close");
    expect(screen.getByTestId("split-summary")).toHaveTextContent("Đều 2 người · 172.500đ");
  });

  it("changing the split by hand drops the items from the expense", async () => {
    await openItems();
    await press("bill-items-use");
    await act(async () =>
      useAddExpenseDraft.getState().setSplit({ ...useAddExpenseDraft.getState().split, mode: "equal" }),
    );
    expect(useAddExpenseDraft.getState().itemBill).toBeNull();
    await press("split-row");
    expect(screen.getByTestId("split-sheet")).toBeTruthy();
  });

  it.each(["light", "dark"] as const)("AC6: uses the %s tokens", async (scheme) => {
    mockScheme = scheme;
    const { colors } = tokensFor(scheme);
    await openItems();
    await press("bill-item-0-member-1");
    expect(style("bill-items-sheet").backgroundColor).toBe(colors.background);
    expect(style("bill-item-0-member-0")).toMatchObject({
      backgroundColor: colors.primarySoft,
      borderColor: colors.primary,
      borderWidth: 1.5,
    });
    expect(style("bill-item-0-member-1")).toMatchObject({
      backgroundColor: colors.surface,
      borderColor: colors.border,
    });
    expect(style("bill-item-name-0").color).toBe(colors.text);
    expect(within(screen.getByTestId("bill-items-sheet")).getByTestId("group-card-name")).toHaveTextContent(
      "Đà Lạt 12/2026",
    );
    await type("bill-item-price-0", "1000");
    expect(style("bill-items-problem")).toMatchObject({ backgroundColor: colors.warningBg, color: colors.warningText });
  });
});
