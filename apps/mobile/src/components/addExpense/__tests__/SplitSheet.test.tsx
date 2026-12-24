import { fireEvent, screen, waitFor, within } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import { AddExpenseSheet } from "../AddExpenseSheet";
import { createGroupRepository } from "@/db/repositories";
import { expenseShares, transactions } from "@/db/schema";
import type { AnyDb } from "@/db/seed";
import { useAddExpenseDraft } from "@/stores/addExpenseDraft";
import { setup } from "@/testing/repoTestUtils";
import { tokensFor } from "@/theme/tokens";

let mockScheme: "light" | "dark" = "light";
jest.mock("@/theme/ThemeProvider", () => ({ useTheme: () => require("@/theme/tokens").tokensFor(mockScheme) }));
jest.setTimeout(20000);

beforeEach(() => {
  mockScheme = "light";
  useAddExpenseDraft.getState().reset();
});

/** The form with an amount, for Tôi, An and Bình, and the split sheet open. */
async function openSplit(amount = "1000000") {
  const onClose = jest.fn();
  const s = setup(() => <AddExpenseSheet onClose={onClose} />);
  const group = await createGroupRepository(s.db as unknown as AnyDb).createGroup({
    name: "Nhóm test",
    members: ["An", "Bình"],
  });
  await s.mount();
  await screen.findByTestId("payer-picker");
  await waitFor(() => expect(screen.getAllByTestId(/^payer-/).length).toBeGreaterThan(1));
  await fireEvent.changeText(screen.getByTestId("amount-input"), amount);
  await fireEvent.press(screen.getByTestId("split-row"));
  await screen.findByTestId("split-sheet");
  return { ...s, onClose, ids: group.members.map((m) => m.id) };
}

const disabled = (id: string) => screen.getByTestId(id).props.accessibilityState.disabled;

describe("SplitSheet", () => {
  it("AC2: splits equally, and again without the person who is unticked", async () => {
    const { ids } = await openSplit();
    expect(screen.getByTestId("split-sheet-title")).toHaveTextContent("Chia 1.000.000đ cho ai?");
    expect(ids.map((id) => screen.getByTestId(`split-share-${id}`).props.children)).toEqual([
      "333.334đ",
      "333.333đ",
      "333.333đ",
    ]);
    expect(within(screen.getByTestId("split-sheet-ok")).getByText("1.000.000đ")).toBeTruthy();
    await fireEvent.press(screen.getByTestId(`member-tick-${ids[2]}`));
    expect(screen.queryByTestId(`split-share-${ids[2]}`)).toBeNull();
    expect(screen.getByTestId(`split-share-${ids[0]}`)).toHaveTextContent("500.000đ");
    await fireEvent.press(screen.getByTestId("split-sheet-done"));
    expect(screen.getByTestId("split-summary")).toHaveTextContent("Đều 2 người · 500.000đ");
  });

  it("AC1: amounts that are 100.000đ short show it and nothing is saved until they match", async () => {
    const { ids, db, onClose } = await openSplit();
    await fireEvent.press(screen.getByTestId("split-mode-amount"));
    for (const [i, value] of ["400000", "400000", "100000"].entries())
      await fireEvent.changeText(screen.getByTestId(`split-amount-${ids[i]}`), value);
    expect(screen.getByTestId("split-sheet-problem")).toHaveTextContent("Còn thiếu 100.000đ");
    expect(screen.queryByTestId("split-sheet-ok")).toBeNull();
    expect(disabled("split-sheet-done")).toBe(true);

    await fireEvent.press(screen.getByTestId("split-sheet-close"));
    expect(screen.getByTestId("split-problem")).toHaveTextContent("Còn thiếu 100.000đ");
    for (const id of ["save-button", "save-another-button"]) {
      expect(disabled(id)).toBe(true);
      await fireEvent.press(screen.getByTestId(id));
    }
    expect(onClose).not.toHaveBeenCalled();
    expect(await db.select().from(transactions)).toHaveLength(0);

    await fireEvent.press(screen.getByTestId("split-row"));
    await fireEvent.changeText(await screen.findByTestId(`split-amount-${ids[2]}`), "200k");
    await fireEvent.press(screen.getByTestId("split-sheet-done"));
    expect(screen.getByTestId("split-summary")).toHaveTextContent("Số tiền · 3 người");
    await fireEvent.press(screen.getByTestId("save-button"));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect((await db.select().from(transactions))[0]).toMatchObject({ amount: 1_000_000, split_mode: "amount" });
    const saved = await db.select().from(expenseShares);
    expect(ids.map((id) => saved.find((r) => r.member_id === id)?.amount)).toEqual([400_000, 400_000, 200_000]);
  });

  it("AC3: percents that are not 100% show the difference and block the save", async () => {
    const { ids, db, onClose } = await openSplit();
    await fireEvent.press(screen.getByTestId("split-mode-percent"));
    expect(screen.getByTestId("split-sheet-ok")).toBeTruthy();
    for (const [i, value] of ["50", "25", "15"].entries())
      await fireEvent.changeText(screen.getByTestId(`split-percent-${ids[i]}`), value);
    expect(screen.getByTestId("split-sheet-problem")).toHaveTextContent("Còn thiếu 10%");
    expect(disabled("save-button")).toBe(true);
    await fireEvent.changeText(screen.getByTestId(`split-percent-${ids[2]}`), "25");
    expect(screen.getByTestId(`split-share-${ids[0]}`)).toHaveTextContent("500.000đ");
    await fireEvent.press(screen.getByTestId("split-sheet-done"));
    await fireEvent.press(screen.getByTestId("save-button"));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect((await db.select().from(transactions))[0]).toMatchObject({ split_mode: "percent" });
    const saved = await db.select().from(expenseShares);
    expect(ids.map((id) => saved.find((r) => r.member_id === id)?.amount)).toEqual([500_000, 250_000, 250_000]);
  });

  it("nobody ticked blocks the save", async () => {
    const { ids } = await openSplit();
    for (const id of ids) await fireEvent.press(screen.getByTestId(`member-tick-${id}`));
    expect(screen.getByTestId("split-sheet-problem")).toHaveTextContent("Chọn ít nhất một người");
    expect(disabled("save-button")).toBe(true);
  });

  it("without an amount it asks for one", async () => {
    await openSplit("");
    expect(screen.getByTestId("split-sheet-title")).toHaveTextContent("Chia cho ai?");
    expect(screen.getByTestId("split-sheet-no-amount")).toBeTruthy();
    expect(screen.queryByTestId("split-sheet-problem")).toBeNull();
  });

  it("Lưu, thêm tiếp goes back to an equal split among everybody", async () => {
    const { ids } = await openSplit();
    await fireEvent.press(screen.getByTestId(`member-tick-${ids[1]}`));
    await fireEvent.press(screen.getByTestId("split-sheet-done"));
    await fireEvent.press(screen.getByTestId("save-another-button"));
    await waitFor(() => expect(screen.getByTestId("amount-input").props.value).toBe(""));
    await fireEvent.changeText(screen.getByTestId("amount-input"), "300k");
    expect(screen.getByTestId("split-summary")).toHaveTextContent("Đều 3 người · 100.000đ");
  });

  it.each(["light", "dark"] as const)("AC4: uses the %s tokens", async (scheme) => {
    mockScheme = scheme;
    const { colors } = tokensFor(scheme);
    const { ids } = await openSplit();
    const bg = (id: string) => StyleSheet.flatten(screen.getByTestId(id).props.style).backgroundColor;
    expect(bg("split-sheet")).toBe(colors.surface);
    expect(bg("split-sheet-ok")).toBe(colors.primarySoft);
    expect(bg("split-mode-equal")).toBe(colors.surface);
    await fireEvent.press(screen.getByTestId("split-mode-amount"));
    await fireEvent.changeText(screen.getByTestId(`split-amount-${ids[0]}`), "0");
    expect(bg("split-sheet-problem")).toBe(colors.warningBg);
  });

  it("#850: Tiếp moves through the members and the last key closes only with a right sum", async () => {
    const { ids, onClose } = await openSplit("300000");
    await fireEvent.press(screen.getByTestId("split-mode-amount"));
    const input = (i: number) => screen.getByTestId(`split-amount-${ids[i]}`);
    expect(input(0).props.returnKeyType).toBe("next");
    expect(input(1).props.returnKeyType).toBe("next");
    expect(input(2).props.returnKeyType).toBe("done");
    await fireEvent(input(0), "submitEditing");
    // Wrong sum: nothing applied, the reason stays, the sheet stays open.
    await fireEvent.changeText(input(0), "1");
    await fireEvent.changeText(input(1), "1");
    await fireEvent.changeText(input(2), "1");
    await fireEvent(input(2), "focus");
    await fireEvent(input(2), "submitEditing");
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByTestId("split-sheet-problem")).toBeTruthy();
    // Right sum: the last key and the button together close once.
    await fireEvent.changeText(input(0), "100000");
    await fireEvent.changeText(input(1), "100000");
    await fireEvent.changeText(input(2), "100000");
    await fireEvent(input(2), "submitEditing");
    expect(screen.queryByTestId("split-sheet")).toBeNull();
  });
});
