import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { AccessibilityInfo } from "react-native";

import { useExpenseChanges } from "@/stores/expenseChanges";
import HistoryScreen, { SEARCH_DEBOUNCE_MS } from "../(tabs)/history";

jest.mock("@/theme/ThemeProvider", () => ({ useTheme: () => require("@/theme/tokens").tokensFor("light") }));
const mockRepos: { current: Record<string, unknown> } = { current: {} };
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn() }),
  useLocalSearchParams: () => ({}),
  useFocusEffect: (cb: () => void | (() => void)) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    require("react").useEffect(cb, [cb]);
  },
}));
jest.mock("@/db/RepositoriesProvider", () => ({ useRepositories: () => mockRepos.current }));

const txn = (id: string) => ({
  id,
  type: "expense",
  amount: 50_000,
  currency: "VND",
  occurred_at: "2026-11-22T03:00:00Z",
  note: `note-${id}`,
  category_id: "c1",
  group_id: null,
  money_source: "Tiền mặt",
  source: "manual",
  deleted_at: null,
});

beforeEach(() => {
  jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(false);
});
afterEach(() => jest.restoreAllMocks());

const setup = (listHistoryPage: jest.Mock) => {
  mockRepos.current = {
    transactions: { listHistoryPage, softDelete: jest.fn() },
    categories: {
      listByKind: async () => [
        { id: "c1", name: "Ăn uống" },
        { id: "c2", name: "Đi lại" },
      ],
    },
    groups: { listGroups: async () => [] },
    groupExpenses: { myUnconvertedInRange: async () => [] },
    customCurrencies: { list: async () => [] },
  };
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <HistoryScreen />
    </QueryClientProvider>,
  );
};
const wait = (ms: number) =>
  act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });

const pageFor = (q: { search?: string; categoryId?: string | null; from?: string }) => ({
  rows: q.search || q.categoryId || !q.from ? [txn("b")] : [txn("a"), txn("b")],
  cursor: null,
});

describe("filter change swaps the whole list", () => {
  it("a search change: old rows are gone and a row in both results is a new instance", async () => {
    await setup(jest.fn(async (q) => pageFor(q)));
    await screen.findByTestId("history-row-anim-a");
    const before = screen.getByTestId("history-list-swap");
    const rowB = screen.getByTestId("history-row-anim-b");
    await fireEvent.changeText(screen.getByTestId("history-search"), "b");
    await wait(SEARCH_DEBOUNCE_MS + 100);
    expect(screen.queryByTestId("history-row-anim-a")).toBeNull();
    expect(screen.getByTestId("history-list-swap")).not.toBe(before);
    expect(screen.getByTestId("history-row-anim-b")).not.toBe(rowB);
  });

  it.each([
    ["month", "history-chip-month", "history-pick-all"],
    ["category", "history-chip-category", "history-pick-category-c2"],
  ])("a %s change swaps the list and remounts shared rows", async (_n, chip, pick) => {
    await setup(jest.fn(async (q) => pageFor(q)));
    await screen.findByTestId("history-row-anim-a");
    const before = screen.getByTestId("history-list-swap");
    const rowB = screen.getByTestId("history-row-anim-b");
    await fireEvent.press(screen.getByTestId(chip));
    await fireEvent.press(await screen.findByTestId(pick));
    await wait(100);
    expect(screen.queryByTestId("history-row-anim-a")).toBeNull();
    expect(screen.getByTestId("history-list-swap")).not.toBe(before);
    expect(screen.getByTestId("history-row-anim-b")).not.toBe(rowB);
  });

  it("a reload after delete / Hoàn tác keeps the same list and the row motion", async () => {
    let remaining = [txn("a"), txn("b")];
    await setup(jest.fn(async () => ({ rows: remaining, cursor: null })));
    await screen.findByTestId("history-row-anim-a");
    const before = screen.getByTestId("history-list-swap");
    const rowB = screen.getByTestId("history-row-anim-b");
    remaining = [txn("b")];
    await act(async () => useExpenseChanges.getState().bump());
    await wait(50);
    expect(screen.queryByTestId("history-row-anim-a")).toBeNull();
    expect(screen.getByTestId("history-list-swap")).toBe(before);
    const after = screen.getByTestId("history-row-anim-b");
    expect(after).toBe(rowB);
    expect(after.props.entering).toBeDefined();
    expect(after.props.exiting).toBeDefined();
    expect(after.props.layout).toBeDefined();
  });

  it("with reduce motion the swap has no fade and still happens at once", async () => {
    (AccessibilityInfo.isReduceMotionEnabled as jest.Mock).mockResolvedValue(true);
    await setup(jest.fn(async (q) => pageFor(q)));
    await screen.findByTestId("history-row-anim-a");
    await wait(20);
    expect(screen.getByTestId("history-list-swap").props.entering).toBeUndefined();
    await fireEvent.changeText(screen.getByTestId("history-search"), "b");
    await wait(SEARCH_DEBOUNCE_MS + 100);
    expect(screen.queryByTestId("history-row-anim-a")).toBeNull();
    expect(screen.getByTestId("history-row-anim-b")).toBeTruthy();
  });

  it("debounce plus the fade fits the 300 ms budget", () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { listSwap } = require("@/lib/motion/layout");
    expect(SEARCH_DEBOUNCE_MS + listSwap.getDuration()).toBeLessThanOrEqual(300);
  });
});
