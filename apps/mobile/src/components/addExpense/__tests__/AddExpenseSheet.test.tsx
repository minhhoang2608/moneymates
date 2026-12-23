import { Keyboard, StyleSheet } from "react-native";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import { AddExpenseSheet } from "../AddExpenseSheet";
import { RepositoriesProvider } from "@/db/RepositoriesProvider";
import { createGroupRepository } from "@/db/repositories";
import { seedGroupExpenses } from "@/db/testing/seedExpenses";
import { openTestDb } from "@/db/testing/testDb";
import { expenseShares, transactions } from "@/db/schema";
import type { AnyDb } from "@/db/seed";
import { mockKeyboard } from "@/testing/keyboard";
import { shouldShowBottomBar } from "@/components/bottomBarVisibility";
import { useAddExpenseDraft } from "@/stores/addExpenseDraft";
import { setSpeechRecognizer, type SpeechHandlers } from "@/voice/speech";
import { catId, setup } from "@/testing/repoTestUtils";

jest.mock("@/theme/ThemeProvider", () => ({ useTheme: () => require("@/theme/tokens").tokensFor("light") }));
let mockAi = false;
jest.mock("@/api/features", () => ({
  useAiAvailable: () => ({ available: mockAi }),
  useRefreshFeatures: () => jest.fn(),
  useCheckingFeatures: () => false,
}));
jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));
jest.setTimeout(20000);

beforeEach(() => {
  mockAi = false;
  useAddExpenseDraft.getState().reset();
  setSpeechRecognizer({ requestPermission: async () => true, start: jest.fn(), stop: jest.fn() });
});
afterAll(() => setSpeechRecognizer(null));

async function mountSheet(members: string[] = ["An", "Bình"]) {
  const onClose = jest.fn();
  const s = setup(() => <AddExpenseSheet onClose={onClose} />);
  await createGroupRepository(s.db as unknown as AnyDb).createGroup({ name: "Nhóm test", members });
  await s.mount();
  await screen.findByTestId("add-expense-sheet");
  await screen.findByTestId("payer-picker");
  await waitFor(() => expect(screen.getAllByTestId(/^payer-/).length).toBeGreaterThan(1));
  return { ...s, onClose };
}

describe("AddExpenseSheet", () => {
  describe("initialMode (#719)", () => {
    async function mountIn(initialMode?: "voice" | "bill") {
      const s = setup(() => <AddExpenseSheet initialMode={initialMode} onClose={jest.fn()} />);
      await createGroupRepository(s.db as unknown as AnyDb).createGroup({ name: "Nhóm test", members: ["An", "Bình"] });
      await s.mount();
      await screen.findByTestId("add-expense-sheet");
    }

    it("opens in Voice with the group card", async () => {
      await mountIn("voice");
      expect(screen.getByTestId("voice-pane")).toBeTruthy();
      expect(screen.getByText("Đổi nhóm")).toBeTruthy();
    });

    it("opens in Chụp bill and asks for the AI consent before the first upload", async () => {
      mockAi = true;
      await mountIn("bill");
      expect(await screen.findByTestId("bill-privacy")).toBeTruthy();
      expect(screen.queryByTestId("bill-camera")).toBeNull();
    });

    it("opens in Nhập tay without a mode", async () => {
      await mountIn();
      expect(await screen.findByTestId("amount-input")).toBeTruthy();
      expect(screen.queryByTestId("voice-pane")).toBeNull();
    });
  });

  it("AC1: the bottom bar is hidden on the sheet route", () => {
    expect(shouldShowBottomBar("/transaction/new", false)).toBe(false);
  });

  describe("the soft keyboard (#705)", () => {
    const margin = () => StyleSheet.flatten(screen.getByTestId("add-expense-sheet").props.style).marginBottom;
    afterEach(() => jest.restoreAllMocks());

    it("the sheet and its Thêm button move above it and come back", async () => {
      const keyboard = mockKeyboard("android");
      await mountSheet();
      await keyboard.show(300);
      expect(margin()).toBe(300);
      expect(screen.getByTestId("save-button")).toBeTruthy();
      await keyboard.hide();
      expect(margin()).toBeUndefined();
    });

    it("opening the amount pad closes it, and the pad stays at the bottom", async () => {
      const keyboard = mockKeyboard("android");
      const dismiss = jest.spyOn(Keyboard, "dismiss").mockImplementation(() => {});
      jest.spyOn(Keyboard, "isVisible").mockReturnValue(true);
      await mountSheet();
      await keyboard.show(300);
      await fireEvent(screen.getByTestId("amount-input"), "focus");
      expect(dismiss).toHaveBeenCalled();
      expect(screen.getByTestId("amount-pad")).toBeTruthy();
      expect(margin()).toBeUndefined();
    });
  });

  it("AC1: switching Voice and back keeps the amount and name", async () => {
    await mountSheet();
    await fireEvent.changeText(screen.getByTestId("amount-input"), "50k");
    await fireEvent.changeText(screen.getByTestId("note-input"), "Cà phê");
    await fireEvent.press(screen.getByTestId("entry-mode-voice"));
    expect(screen.getByTestId("voice-pane")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("entry-mode-manual"));
    expect(screen.getByTestId("amount-input").props.value).toBe("50k");
    expect(screen.getByTestId("note-input").props.value).toBe("Cà phê");
  });

  describe("the Voice sentence (#554)", () => {
    const start = jest.fn((_l: string, h: SpeechHandlers) => h.onText("phở 50k"));
    async function sayInVoice() {
      start.mockClear();
      let handlers: SpeechHandlers | undefined;
      setSpeechRecognizer({
        requestPermission: async () => true,
        start: (l, h) => {
          handlers = h;
          start(l, h);
        },
        stop: () => handlers?.onEnd(),
      });
      await fireEvent.press(screen.getByTestId("entry-mode-voice"));
      await waitFor(() => expect(start).toHaveBeenCalledTimes(1));
      await fireEvent.press(await screen.findByTestId("voice-stop"));
      expect(await screen.findByTestId("voice-text-input")).toBeTruthy();
    }

    it("switching to Nhập tay and back returns to the review without the microphone", async () => {
      await mountSheet();
      await sayInVoice();
      await fireEvent.changeText(screen.getByTestId("voice-text-input"), "phở 70k");
      await fireEvent.press(screen.getByTestId("entry-mode-manual"));
      expect(screen.queryByTestId("voice-review")).toBeNull();
      await fireEvent.press(screen.getByTestId("entry-mode-voice"));
      expect(screen.getByTestId("voice-text-input").props.value).toBe("phở 70k");
      expect(screen.getByTestId("voice-preview-amount")).toHaveTextContent("70.000đ");
      await act(async () => new Promise((r) => setTimeout(r, 20)));
      expect(start).toHaveBeenCalledTimes(1);
    });

    it("changing the group keeps the sentence and recomputes the preview for its members", async () => {
      const { db } = openTestDb();
      const groups = createGroupRepository(db as unknown as AnyDb);
      const three = await groups.createGroup({ name: "Nhóm ba", members: ["An", "Bình"] });
      const four = await groups.createGroup({ name: "Nhóm bốn", members: ["Chi", "Dũng", "Hà"] });
      await render(
        <RepositoriesProvider db={db}>
          <AddExpenseSheet groupId={three.id} onClose={jest.fn()} />
        </RepositoriesProvider>,
      );
      await screen.findByTestId("payer-picker");
      await sayInVoice();
      expect(screen.getByTestId("voice-preview-group")).toHaveTextContent("Nhóm ba");
      expect(screen.getByTestId("voice-preview-split")).toHaveTextContent("Đều 3 người");
      await fireEvent.press(screen.getByTestId("group-card"));
      await fireEvent.press(await screen.findByTestId(`target-row-${four.id}`));
      await waitFor(() => expect(screen.getByTestId("voice-preview-group")).toHaveTextContent("Nhóm bốn"));
      await waitFor(() => expect(screen.getByTestId("voice-preview-split")).toHaveTextContent("Đều 4 người"));
      expect(screen.getByTestId("voice-text-input").props.value).toBe("phở 50k");
      expect(start).toHaveBeenCalledTimes(1);
    });

    it("closing the sheet discards the sentence", async () => {
      const { db } = await mountSheet();
      await sayInVoice();
      await screen.unmount();
      await render(
        <RepositoriesProvider db={db}>
          <AddExpenseSheet onClose={jest.fn()} />
        </RepositoriesProvider>,
      );
      await screen.findByTestId("payer-picker");
      expect(useAddExpenseDraft.getState().voiceText).toBe("");
    });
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
