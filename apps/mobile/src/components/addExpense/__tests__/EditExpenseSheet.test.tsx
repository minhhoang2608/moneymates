import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { eq } from "drizzle-orm";

import { AddExpenseSheet } from "../AddExpenseSheet";
import { RepositoriesProvider } from "@/db/RepositoriesProvider";
import { createGroupExpenseRepository, createGroupRepository } from "@/db/repositories";
import { expenseShares, transactions } from "@/db/schema";
import type { AnyDb } from "@/db/seed";
import { openTestDb } from "@/db/testing/testDb";
import { useAddExpenseDraft } from "@/stores/addExpenseDraft";
import { useToast } from "@/stores/toast";
import { catId } from "@/testing/repoTestUtils";

jest.mock("@/theme/ThemeProvider", () => ({ useTheme: () => require("@/theme/tokens").tokensFor("light") }));
jest.setTimeout(20000);

beforeEach(() => {
  useAddExpenseDraft.getState().reset();
  useToast.getState().hide();
});

type Seed = {
  mode?: "equal" | "amount" | "percent";
  shares?: (ids: string[]) => { memberId: string; amount?: number; bp?: number }[];
  amount?: number;
  /** A member who joins the group after the expense was saved. */
  addLater?: string;
};

async function mountEdit(seed: Seed = {}) {
  const { db } = openTestDb();
  const adb = db as unknown as AnyDb;
  const group = await createGroupRepository(adb).createGroup({ name: "Nhóm test", members: ["An", "Bình", "Chi"] });
  const g = await createGroupRepository(adb).getGroup(group.id);
  const ids = g.members.map((m) => m.id);
  const an = g.members.find((m) => m.displayName === "An")!;
  const repo = createGroupExpenseRepository(adb);
  const row = await repo.createGroupExpense({
    groupId: group.id,
    amount: seed.amount ?? 800_000,
    payerMemberId: an.id,
    splitMode: seed.mode ?? "equal",
    shares: seed.shares ? seed.shares(ids) : ids.map((memberId) => ({ memberId })),
    occurredAt: "2026-11-05T03:00:00Z",
    categoryId: catId("Ăn uống"),
    note: "Ăn tối",
  });
  if (seed.addLater) await createGroupRepository(adb).addMember(group.id, seed.addLater);
  const onClose = jest.fn();
  await render(
    <RepositoriesProvider db={db}>
      <AddExpenseSheet expenseId={row.id} onClose={onClose} />
    </RepositoriesProvider>,
  );
  await screen.findByTestId("add-expense-sheet");
  await waitFor(() => expect(screen.getAllByTestId(/^payer-/).length).toBeGreaterThan(1));
  return { db, row, ids, an, onClose, memberIds: ids };
}

const liveShares = async (db: Awaited<ReturnType<typeof mountEdit>>["db"], id: string) =>
  (await db.select().from(expenseShares).where(eq(expenseShares.transaction_id, id)))
    .filter((s) => !s.deleted_at)
    .map((s) => s.amount)
    .sort();

describe("Edit expense in the shared sheet", () => {
  it("AC1: prefilled, no mode switcher, group card locked", async () => {
    const { an } = await mountEdit({
      amount: 800_000,
      shares: (ids) => ids.slice(0, 4).map((memberId) => ({ memberId })),
    });
    expect(screen.getByText("Sửa khoản chi")).toBeTruthy();
    expect(screen.queryByTestId("entry-mode-voice")).toBeNull();
    expect(screen.getByTestId("amount-input").props.value).toBe("800000");
    expect(screen.getByTestId("note-input").props.value).toBe("Ăn tối");
    expect(screen.getByTestId(`category-chip-${catId("Ăn uống")}`).props.accessibilityState.selected).toBe(true);
    expect(screen.getByTestId(`payer-${an.id}`).props.accessibilityState.selected).toBe(true);
    expect(screen.getByTestId("split-summary")).toHaveTextContent("Đều 4 người · 200.000đ");
    expect(screen.getByTestId("group-card-name")).toHaveTextContent("Nhóm test");
    expect(screen.getByTestId("group-card").props.accessibilityState.disabled).toBe(true);
  });

  it("AC1: Lưu lại updates the amount, payer and recomputes the shares", async () => {
    const { db, row, ids } = await mountEdit();
    const before = (await db.select().from(transactions).where(eq(transactions.id, row.id)))[0];
    await fireEvent.changeText(screen.getByTestId("amount-input"), "900000");
    const other = ids.find((id) => id !== row.paid_by_member_id)!;
    await fireEvent.press(screen.getByTestId(`payer-${other}`));
    await fireEvent.press(screen.getByTestId("save-button"));
    await waitFor(() => expect(useToast.getState().text).toBe("Đã lưu thay đổi"));
    const after = (await db.select().from(transactions).where(eq(transactions.id, row.id)))[0];
    expect(after.amount).toBe(900_000);
    expect(after.paid_by_member_id).toBe(other);
    expect(after.updated_at > before.updated_at).toBe(true);
    expect(await liveShares(db, row.id)).toEqual([225_000, 225_000, 225_000, 225_000]);
  });

  it("AC2: Xoá asks, Huỷ keeps the row, confirm deletes and Hoàn tác restores", async () => {
    const { db, row, onClose } = await mountEdit();
    await fireEvent.press(screen.getByTestId("delete-button"));
    await screen.findByTestId("expense-delete-popup");
    expect(screen.getByText("Nhóm test · An trả")).toBeTruthy(); // #663
    await fireEvent.press(screen.getByTestId("expense-delete-popup-cancel"));
    expect((await db.select().from(transactions).where(eq(transactions.id, row.id)))[0].deleted_at).toBeNull();
    await fireEvent.press(screen.getByTestId("delete-button"));
    await screen.findByTestId("expense-delete-popup");
    await fireEvent.press(screen.getByTestId("expense-delete-popup-confirm"));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect((await db.select().from(transactions).where(eq(transactions.id, row.id)))[0].deleted_at).not.toBeNull();
    const action = useToast.getState().action!;
    expect(action.label).toBe("Hoàn tác");
    action.onPress();
    await waitFor(async () =>
      expect((await db.select().from(transactions).where(eq(transactions.id, row.id)))[0].deleted_at).toBeNull(),
    );
  });

  it("AC3: a by-amount split that no longer matches blocks saving", async () => {
    const { db, row } = await mountEdit({
      mode: "amount",
      amount: 800_000,
      shares: (ids) => [
        { memberId: ids[0], amount: 500_000 },
        { memberId: ids[1], amount: 300_000 },
      ],
    });
    expect(screen.queryByTestId("split-problem")).toBeNull();
    await fireEvent.changeText(screen.getByTestId("amount-input"), "900000");
    expect(screen.getByTestId("split-problem")).toHaveTextContent("Còn thiếu 100.000đ");
    expect(screen.getByTestId("save-button").props.accessibilityState.disabled).toBe(true);
    await fireEvent.press(screen.getByTestId("save-button"));
    expect((await db.select().from(transactions).where(eq(transactions.id, row.id)))[0].amount).toBe(800_000);
  });

  it("AC3: Đổi cách chia opens on the stored split and the corrected amounts are saved", async () => {
    const { db, row, ids } = await mountEdit({
      mode: "amount",
      shares: (m) => [
        { memberId: m[0], amount: 500_000 },
        { memberId: m[1], amount: 300_000 },
      ],
    });
    await fireEvent.changeText(screen.getByTestId("amount-input"), "900000");
    await fireEvent.press(screen.getByTestId("split-row"));
    await screen.findByTestId("split-sheet");
    expect(screen.getByTestId(`split-amount-${ids[0]}`).props.value).toBe("500000");
    expect(screen.queryByTestId(`split-amount-${ids[2]}`)).toBeNull();
    await fireEvent.changeText(screen.getByTestId(`split-amount-${ids[1]}`), "400000");
    await fireEvent.press(screen.getByTestId("split-sheet-done"));
    expect(screen.queryByTestId("split-problem")).toBeNull();
    await fireEvent.press(screen.getByTestId("save-button"));
    await waitFor(async () => expect(await liveShares(db, row.id)).toEqual([400_000, 500_000]));
  });

  it("the amount pad hides the form, Tiếp tục brings it back (#690)", async () => {
    await mountEdit();
    await fireEvent(screen.getByTestId("amount-input"), "focus");
    expect(screen.getByTestId("amount-pad-value")).toHaveTextContent("800.000đ");
    expect(screen.queryByTestId("note-input")).toBeNull();
    await fireEvent.press(screen.getByTestId("amount-continue"));
    expect(screen.getByTestId("note-input").props.value).toBe("Ăn tối");
  });

  it("a member added after the expense is not pulled into the split", async () => {
    const { db, row } = await mountEdit({ addLater: "Dũng" });
    expect(screen.getAllByTestId(/^payer-[^p]/).length).toBe(5);
    expect(screen.getByTestId("split-summary")).toHaveTextContent("Đều 4 người · 200.000đ");
    await fireEvent.press(screen.getByTestId("save-button"));
    await waitFor(() => expect(useToast.getState().text).toBe("Đã lưu thay đổi"));
    expect(await liveShares(db, row.id)).toEqual([200_000, 200_000, 200_000, 200_000]);
  });

  it("closes once, without rendering, when the expense no longer exists", async () => {
    const { db } = openTestDb();
    const onClose = jest.fn();
    await render(
      <RepositoriesProvider db={db}>
        <AddExpenseSheet expenseId="gone" onClose={onClose} />
      </RepositoriesProvider>,
    );
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(screen.queryByTestId("add-expense-sheet")).toBeNull();
  });

  it("AC3: a percent split stays valid when the amount changes", async () => {
    const { db, row } = await mountEdit({
      mode: "percent",
      amount: 800_000,
      shares: (ids) => [
        { memberId: ids[0], bp: 7000 },
        { memberId: ids[1], bp: 3000 },
      ],
    });
    await fireEvent.changeText(screen.getByTestId("amount-input"), "1000000");
    expect(screen.queryByTestId("split-problem")).toBeNull();
    await fireEvent.press(screen.getByTestId("save-button"));
    await waitFor(async () => expect(await liveShares(db, row.id)).toEqual([300_000, 700_000]));
  });
});
