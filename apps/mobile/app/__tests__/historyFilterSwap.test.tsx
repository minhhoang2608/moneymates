import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { AccessibilityInfo } from "react-native";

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

it("a search change swaps the list: old rows are gone when new rows appear", async () => {
  const listHistoryPage = jest.fn(async (q: { search?: string }) => ({
    rows: q.search ? [txn("b")] : [txn("a"), txn("b")],
    cursor: null,
  }));
  mockRepos.current = {
    transactions: { listHistoryPage, softDelete: jest.fn() },
    categories: { listByKind: async () => [{ id: "c1", name: "Ăn uống" }] },
    groups: { listGroups: async () => [] },
    groupExpenses: { myUnconvertedInRange: async () => [] },
    customCurrencies: { list: async () => [] },
  };
  await render(
    <QueryClientProvider client={new QueryClient()}>
      <HistoryScreen />
    </QueryClientProvider>,
  );
  await screen.findByTestId("history-row-anim-a");
  const before = screen.getByTestId("history-list-swap");
  await fireEvent.changeText(screen.getByTestId("history-search"), "b");
  await act(async () => {
    await new Promise((r) => setTimeout(r, SEARCH_DEBOUNCE_MS + 100));
  });
  expect(screen.queryByTestId("history-row-anim-a")).toBeNull();
  expect(screen.getByTestId("history-row-anim-b")).toBeTruthy();
  expect(screen.getByTestId("history-list-swap")).not.toBe(before);
});
