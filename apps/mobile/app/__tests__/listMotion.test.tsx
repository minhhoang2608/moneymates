import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react-native";
import { AccessibilityInfo } from "react-native";

import GroupsScreen from "../(tabs)/groups";
import HistoryScreen from "../(tabs)/history";
import OverviewScreen from "../(tabs)/index";
import { monthKeyOf } from "@/lib/stats/monthKey";

jest.mock("@/theme/ThemeProvider", () => ({ useTheme: () => require("@/theme/tokens").tokensFor("light") }));

// Direct renders with deferred repositories, to observe the loading state before the data arrives.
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

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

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

describe("history", () => {
  const setup = (rows: ReturnType<typeof txn>[]) => {
    const list = deferred<unknown[]>();
    const softDelete = jest.fn(async () => {});
    mockRepos.current = {
      transactions: {
        listHistoryPage: async () => ({ rows: await list.promise, cursor: null }),
        softDelete,
      },
      categories: { listByKind: async () => [{ id: "c1", name: "Ăn uống" }] },
      groups: { listGroups: async () => [] },
      groupExpenses: { myUnconvertedInRange: async () => [] },
      customCurrencies: { list: async () => [] },
    };
    return { release: () => list.resolve(rows), softDelete };
  };

  it("AC2: shows a skeleton first, then the rows", async () => {
    const { release } = setup([txn("a"), txn("b")]);
    await render(
      <QueryClientProvider client={new QueryClient()}>
        <HistoryScreen />
      </QueryClientProvider>,
    );
    expect(screen.getByTestId("history-skeleton")).toBeTruthy();
    expect(screen.queryByTestId("history-row-anim-a")).toBeNull();
    release();
    await screen.findByTestId("history-row-anim-a");
    expect(screen.queryByTestId("history-skeleton")).toBeNull();
    expect(screen.getByTestId("history-row-anim-b")).toBeTruthy();
  });

  it("AC1: rows carry entering, exiting and layout animations", async () => {
    const { release } = setup([txn("a")]);
    await render(
      <QueryClientProvider client={new QueryClient()}>
        <HistoryScreen />
      </QueryClientProvider>,
    );
    release();
    const row = await screen.findByTestId("history-row-anim-a");
    expect(row.props.entering).toBeDefined();
    expect(row.props.exiting).toBeDefined();
    expect(row.props.layout).toBeDefined();
  });

  it("AC4: no animations with reduce motion", async () => {
    jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(true);
    const { release } = setup([txn("a")]);
    await render(
      <QueryClientProvider client={new QueryClient()}>
        <HistoryScreen />
      </QueryClientProvider>,
    );
    release();
    await screen.findByTestId("history-row-anim-a");
    await waitFor(() => expect(screen.getByTestId("history-row-anim-a").props.entering).toBeUndefined());
    const row = screen.getByTestId("history-row-anim-a");
    expect(row.props.exiting).toBeUndefined();
    expect(row.props.layout).toBeUndefined();
  });
});

describe("overview", () => {
  const data = {
    month: monthKeyOf(new Date().toISOString()), // the banner shows for the current month only
    overview: {
      expenseTotal: 200_000,
      incomeTotal: 0,
      lastExpenseTotal: 100_000,
      myShareTotal: 0,
      alert: "up",
      percent: 100,
      top: [{ category: "Ăn uống", amount: 200_000 }],
    },
    recent: [
      {
        id: "a",
        title: "note-a",
        amount: 50_000,
        myShare: 25_000,
        groupName: "Đà Lạt",
        payerName: "An",
        category: { name: "Ăn uống", icon: "ĂU", color: "#0E7C66" },
      },
    ],
    hasAny: true,
  };

  let queryClient: QueryClient;
  beforeEach(() => {
    queryClient = new QueryClient({ defaultOptions: { queries: { gcTime: 0, retry: false } } });
  });
  afterEach(() => queryClient.clear());

  const setup = () => {
    const d = deferred<unknown>();
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    jest.spyOn(require("@/lib/stats/loadOverview"), "loadOverview").mockReturnValue(d.promise);
    mockRepos.current = {
      profile: { getProfile: async () => ({ display_name: "Hoàng" }) },
      preferences: { getAlertOverLastMonth: async () => true },
      groups: { countGroups: async () => 0, listGroups: async () => [] },
      customCurrencies: { list: async () => [] },
      groupExpenses: {
        mySharesInMonth: jest.fn(),
        getDayTotals: async () => ({}),
        getMonthSummary: async () => ({
          total: 0,
          previousTotal: 0,
          receivable: 0,
          changeBp: null,
          alert: "none",
          unconverted: [],
        }),
        getYearMonthTotals: async () => ({}),
      },
    };
    return d;
  };

  it("AC2: shows a skeleton, then the data", async () => {
    const d = setup();
    await render(
      <QueryClientProvider client={queryClient}>
        <OverviewScreen />
      </QueryClientProvider>,
    );
    expect(screen.getByTestId("overview-skeleton")).toBeTruthy();
    expect(screen.queryByTestId("overview-top")).toBeNull();
    d.resolve(data);
    await screen.findByTestId("overview-top");
    expect(screen.queryByTestId("overview-skeleton")).toBeNull();
  });

  it("AC3: cards and the banner fade in", async () => {
    const d = setup();
    await render(
      <QueryClientProvider client={queryClient}>
        <OverviewScreen />
      </QueryClientProvider>,
    );
    d.resolve(data);
    await screen.findByTestId("overview-top");
    for (const id of ["overview-banner", "overview-top", "overview-recent"]) {
      expect(screen.getByTestId(id).props.entering).toBeDefined();
    }
  });

  it("AC4: no fade with reduce motion", async () => {
    jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(true);
    const d = setup();
    await render(
      <QueryClientProvider client={queryClient}>
        <OverviewScreen />
      </QueryClientProvider>,
    );
    d.resolve(data);
    await screen.findByTestId("overview-top");
    await waitFor(() => expect(screen.getByTestId("overview-top").props.entering).toBeUndefined());
    expect(screen.getByTestId("overview-banner").props.entering).toBeUndefined();
  });
});

describe("groups", () => {
  it("AC2: shows a skeleton first, then the cards", async () => {
    const d = deferred<unknown[]>();
    mockRepos.current = {
      groups: { listGroups: () => d.promise },
      settlements: { listOpenBalances: async () => [] },
      customCurrencies: { list: async () => [] },
    };
    await render(<GroupsScreen />);
    expect(screen.getByTestId("groups-skeleton")).toBeTruthy();
    d.resolve([
      {
        id: "g1",
        name: "Đà Lạt",
        icon: "trip",
        start_date: null,
        end_date: null,
        total: 0,
        members: [{ id: "m1", displayName: "Tôi", isMe: true }],
      },
    ]);
    await screen.findByTestId("group-card-g1");
    expect(screen.queryByTestId("groups-skeleton")).toBeNull();
  });
});
