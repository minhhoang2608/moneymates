import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import { AddExpenseSheet } from "../AddExpenseSheet";
import { RepositoriesProvider } from "@/db/RepositoriesProvider";
import { createGroupRepository } from "@/db/repositories";
import { seedGroupExpenses } from "@/db/testing/seedExpenses";
import { openTestDb } from "@/db/testing/testDb";
import { expenseShares, transactions } from "@/db/schema";
import type { AnyDb } from "@/db/seed";
import { shouldShowBottomBar } from "@/components/bottomBarVisibility";
import { useAddExpenseDraft } from "@/stores/addExpenseDraft";
import { catId, setup } from "@/testing/repoTestUtils";

jest.mock("@/theme/ThemeProvider", () => ({ useTheme: () => require("@/theme/tokens").tokensFor("light") }));
jest.setTimeout(20000);

beforeEach(() => useAddExpenseDraft.getState().reset());

async function mountSheet(members: string[] = ["An", "Bình"]) {
  const onClose = jest.fn();
  const onVoice = jest.fn();
  const s = setup(() => <AddExpenseSheet onClose={onClose} onVoice={onVoice} />);
  await createGroupRepository(s.db as unknown as AnyDb).createGroup({ name: "Nhóm test", members });
  await s.mount();
  await screen.findByTestId("add-expense-sheet");
  await screen.findByTestId("payer-picker");
  await waitFor(() => expect(screen.getAllByTestId(/^payer-/).length).toBeGreaterThan(1));
  return { ...s, onClose, onVoice };
}

describe("AddExpenseSheet", () => {
  it("AC1: the bottom bar is hidden on the sheet route", () => {
    expect(shouldShowBottomBar("/transaction/new", false)).toBe(false);
  });

  it("AC1: switching Voice and back keeps the amount and name", async () => {
    await mountSheet();
    await fireEvent.changeText(screen.getByTestId("amount-input"), "50k");
    await fireEvent.changeText(screen.getByTestId("note-input"), "Cà phê");
    await fireEvent.press(screen.getByTestId("entry-mode-voice"));
    expect(screen.getByTestId("mode-pane-voice")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("entry-mode-manual"));
    expect(screen.getByTestId("amount-input").props.value).toBe("50k");
    expect(screen.getByTestId("note-input").props.value).toBe("Cà phê");
  });

  it("AC1: the voice pane button opens the voice screen with the group", async () => {
    const { onVoice } = await mountSheet();
    await fireEvent.press(screen.getByTestId("entry-mode-voice"));
    await fireEvent.press(screen.getByTestId("mode-open-voice"));
    expect(onVoice).toHaveBeenCalledWith(expect.any(String));
  });

  it("AC2: pad digits 2,0,0 mean 200.000đ and a suggestion sets an integer amount", async () => {
    await mountSheet();
    await fireEvent(screen.getByTestId("amount-input"), "focus");
    for (const k of ["2", "0", "0"]) await fireEvent.press(screen.getByTestId(`pad-key-${k}`));
    expect(screen.getByTestId("amount-pad-value")).toHaveTextContent("200.000đ");
    await fireEvent.press(screen.getByTestId("amount-suggestion-1"));
    expect(useAddExpenseDraft.getState().amountVnd).toBe(2_000_000);
    await fireEvent.press(screen.getByTestId("amount-continue"));
    expect(screen.queryByTestId("amount-pad")).toBeNull();
  });

  it("category is auto-picked from the name until the user taps a chip", async () => {
    await mountSheet();
    await fireEvent.changeText(screen.getByTestId("note-input"), "Đổ xăng");
    const move = catId("Di chuyển");
    await waitFor(() =>
      expect(screen.getByTestId(`category-chip-${move}`).props.accessibilityState.selected).toBe(true),
    );
    await fireEvent.press(screen.getByTestId(`category-chip-${catId("Ăn uống")}`));
    await fireEvent.changeText(screen.getByTestId("note-input"), "Đổ xăng xe");
    expect(screen.getByTestId(`category-chip-${catId("Ăn uống")}`).props.accessibilityState.selected).toBe(true);
  });

  it("AC3/AC5: Lưu, thêm tiếp saves once with exact equal shares and clears the form", async () => {
    const { db } = await mountSheet(["An", "Bình"]);
    await fireEvent.changeText(screen.getByTestId("amount-input"), "1000000");
    await fireEvent.changeText(screen.getByTestId("note-input"), "Ăn tối");
    expect(screen.getByTestId("split-summary")).toHaveTextContent("Đều 3 người · 333.334đ");
    await fireEvent.press(screen.getByTestId("save-another-button"));
    await waitFor(() => expect(screen.getByTestId("amount-input").props.value).toBe(""));
    expect(screen.getByTestId("note-input").props.value).toBe("");
    expect(screen.getByTestId("group-card")).toBeTruthy();
    const rows = await db.select().from(transactions);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ amount: 1_000_000, note: "Ăn tối", source: "manual" });
    const shares = (await db.select().from(expenseShares)).map((r) => r.amount).sort();
    expect(shares).toEqual([333_333, 333_333, 333_334]);
  });

  it("AC3: Lưu chi tiêu saves and closes", async () => {
    const { onClose, db } = await mountSheet();
    await fireEvent.changeText(screen.getByTestId("amount-input"), "50k");
    await fireEvent.press(screen.getByTestId("save-button"));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(await db.select().from(transactions)).toHaveLength(1);
  });

  it("an empty amount does not save", async () => {
    const { onClose, db } = await mountSheet();
    await fireEvent.press(screen.getByTestId("save-button"));
    expect(onClose).not.toHaveBeenCalled();
    expect(await db.select().from(transactions)).toHaveLength(0);
  });

  it("a remount with a dirty draft store shows an empty form on the first render", async () => {
    useAddExpenseDraft.setState({ amountText: "999k", amountVnd: 999_000, name: "Cũ" });
    const s = setup(() => <AddExpenseSheet onClose={jest.fn()} />);
    await s.mount();
    expect(screen.getByTestId("amount-input").props.value).toBe("");
    expect(screen.getByTestId("note-input").props.value).toBe("");
  });

  it("AC4: with 5.000 expenses the sheet mounts fast and opening reads no expense_shares and only aggregate transaction queries", async () => {
    const { sqlite, db } = openTestDb();
    const g = await createGroupRepository(db as unknown as AnyDb).createGroup({
      name: "Nhóm test",
      members: ["An", "Bình"],
    });
    seedGroupExpenses(sqlite, {
      groupId: g.id,
      memberIds: g.members.map((m) => m.id),
      categoryId: catId("Ăn uống", "expense"),
      count: 5000,
    });
    const prepared: string[] = [];
    const proto = Object.getPrototypeOf(sqlite) as { prepare: (sql: string, ...a: unknown[]) => unknown };
    const original = proto.prepare;
    const spy = jest.spyOn(proto, "prepare").mockImplementation(function (this: unknown, sql: string, ...a: unknown[]) {
      prepared.push(sql);
      return original.call(this, sql, ...a);
    });
    try {
      const t0 = performance.now();
      await render(
        <RepositoriesProvider db={db}>
          <AddExpenseSheet onClose={jest.fn()} />
        </RepositoriesProvider>,
      );
      await screen.findByTestId("add-expense-sheet");
      await screen.findByTestId("payer-picker");
      expect(performance.now() - t0).toBeLessThan(500);
    } finally {
      spy.mockRestore();
    }
    expect(prepared.length).toBeGreaterThan(0);
    // Opening never reads the share rows. The only transactions reads are the default-target lookup
    // (latest expense, per-group aggregates), which are SQL aggregates or limited, never a row scan.
    expect(prepared.filter((q) => /\bexpense_shares\b/.test(q))).toEqual([]);
    const txnReads = prepared.filter((q) => /\bfrom "transactions"/.test(q));
    expect(txnReads.length).toBeLessThanOrEqual(6);
    expect(txnReads.filter((q) => !/group by|limit \?/i.test(q))).toEqual([]);
  });
});
