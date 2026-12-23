import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { useExpenseChanges } from "@/stores/expenseChanges";

import { PREFETCH_DELAY_MS, useHomeMonth } from "../useHomeMonth";

const mockDayTotals = jest.fn(async (_year: number, _month: number) => ({}));
const mockReceivable = jest.fn(async () => 50_000);
const mockRepos = {
  settlements: { totalReceivable: mockReceivable },
  groupExpenses: {
    getDayTotals: mockDayTotals,
    getMonthSummary: async (_year: number, month: number, loadReceivable: () => Promise<number>) => ({
      total: month,
      previousTotal: 0,
      receivable: await loadReceivable(),
      changeBp: null,
      alert: "none",
    }),
  },
};
jest.mock("@/db/RepositoriesProvider", () => ({ useRepositories: () => mockRepos }));
jest.mock("expo-router", () => ({
  // Runs the focus callback on mount, like a screen that gets the focus.
  useFocusEffect: (cb: () => void) => jest.requireActual("react").useEffect(cb, [cb]),
}));

let client: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);
const months = () => mockDayTotals.mock.calls.map(([, m]) => m);

beforeEach(() => {
  jest.clearAllMocks();
  client = new QueryClient();
});
afterEach(() => client.clear());

const mount = (month: number) =>
  renderHook(({ m }: { m: number }) => useHomeMonth({ year: 2026, month: m }), {
    wrapper,
    initialProps: { m: month },
  });

describe("useHomeMonth (#581)", () => {
  it("shows the picked month before it reads the neighbouring months", async () => {
    const { result, unmount } = await mount(6);
    await waitFor(() => expect(result.current.data?.summary.total).toBe(6));
    expect(months()).toEqual([6]);
    await waitFor(() => expect(months()).toEqual([6, 5, 7]), { timeout: PREFETCH_DELAY_MS + 1000 });
    await unmount();
  });

  it("does not read the neighbours of a month that was only passed through", async () => {
    const { result, rerender, unmount } = await mount(3);
    await waitFor(() => expect(result.current.data?.summary.total).toBe(3));
    await rerender({ m: 8 });
    await waitFor(() => expect(months()).toEqual([3, 8, 7, 9]), { timeout: PREFETCH_DELAY_MS + 1000 });
    await unmount();
  });

  it("reads Còn được nhận once for all months, and again after an expense changed", async () => {
    const { result, rerender, unmount } = await mount(6);
    await waitFor(() => expect(result.current.data?.summary.receivable).toBe(50_000));
    await rerender({ m: 9 });
    await waitFor(() => expect(result.current.data?.summary.total).toBe(9));
    expect(mockReceivable).toHaveBeenCalledTimes(1);

    mockReceivable.mockResolvedValue(80_000);
    await act(async () => useExpenseChanges.getState().bump());
    await waitFor(() => expect(result.current.data?.summary.receivable).toBe(80_000));
    expect(mockReceivable).toHaveBeenCalledTimes(2);
    await unmount();
  });

  it("payment > Home and undo > Home show the new receivable after a bump (#713)", async () => {
    mockReceivable.mockResolvedValue(50_000);
    const { result, unmount } = await mount(6);
    await waitFor(() => expect(result.current.data?.summary.receivable).toBe(50_000));
    mockReceivable.mockResolvedValue(30_000);
    await act(async () => useExpenseChanges.getState().bump());
    await waitFor(() => expect(result.current.data?.summary.receivable).toBe(30_000));
    mockReceivable.mockResolvedValue(50_000);
    await act(async () => useExpenseChanges.getState().bump());
    await waitFor(() => expect(result.current.data?.summary.receivable).toBe(50_000));
    await unmount();
  });

  it("a remounted Home does not reuse a receivable that changed meanwhile (#713)", async () => {
    mockReceivable.mockResolvedValue(50_000);
    const first = await mount(6);
    await waitFor(() => expect(first.result.current.data?.summary.receivable).toBe(50_000));
    await first.unmount();
    mockReceivable.mockResolvedValue(30_000);
    const second = await mount(6);
    await waitFor(() => expect(second.result.current.data?.summary.receivable).toBe(30_000));
    await second.unmount();
  });
});
