import { useQueryClient } from "@tanstack/react-query";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FlatList, StyleSheet, Text, View } from "react-native";
import Animated, { LayoutAnimationConfig } from "react-native-reanimated";

import { SearchField } from "@/components/SearchField";
import { SkeletonList } from "@/components/Skeleton";
import { FilterChips, type Chip } from "@/components/history/FilterChips";
import type { RowPlace } from "@/components/history/rowPlace";
import { HistoryListRow } from "@/components/history/HistoryListRow";
import { useExpenseDelete, type DeletableExpense } from "@/components/expense/useExpenseDelete";
import { SheetPicker, type SheetOption } from "@/components/transaction/SheetPicker";
import { UnconvertedRow } from "@/components/summary/UnconvertedRow";
import { repoScope } from "@/db/trackWrites";
import { useRepositories } from "@/db/RepositoriesProvider";
import type { CategoryRow, HistoryCursor, HistoryRowData } from "@/db/repositories";
import { HISTORY_PAGE_SIZE, historyFirstKey, loadHistoryFirst, unconvertedRange } from "@/lib/history/loadHistoryFirst";
import { useOwnCurrencies } from "@/hooks/useOwnCurrencies";
import { vi } from "@/i18n/vi";
import {
  defaultFilters,
  emptyFilters,
  groupByDay,
  type DayGroup,
  monthBounds,
  monthNumber,
  parseHistoryParams,
  recentMonths,
  toTransactionFilter,
  type HistoryFilters,
} from "@/lib/history";
import { convertDayTotals } from "@/lib/history/dayTotals";
import type { Unconverted } from "@/lib/stats/fxTotals";
import { dayBounds } from "@/lib/stats/homeCalendar";
import { formatVnd } from "@/lib/money";
import { listSwapProps, useReduceMotion } from "@/lib/motion";
import { useDataVersion } from "@/stores/dataVersion";
import { useExpenseChanges } from "@/stores/expenseChanges";
import { fontFamily, fontSize, layout } from "@/theme";
import { useTheme, type Theme } from "@/theme/ThemeProvider";
import { useThemedStyles } from "@/theme/useThemedStyles";

export const historyLayout = { headerGap: 12, listTop: 12, dayGap: 14 } as const;

const ALL = "__all__";
type Picker = "month" | "group" | "category" | null;
export { HISTORY_PAGE_SIZE };
/** Items (rows and day headers) mounted at first, about one and a half screens. */
export const HISTORY_INITIAL_ITEMS = 15;
export const SEARCH_DEBOUNCE_MS = 100;

type Item = { kind: "header"; group: DayGroup<HistoryRowData> } | { kind: "row"; txn: HistoryRowData; place: RowPlace };

const keyOf = (it: Item) => (it.kind === "header" ? `h-${it.group.dayKey}` : it.txn.id);

function flatten(rows: HistoryRowData[]): Item[] {
  const items: Item[] = [];
  for (const g of groupByDay(rows)) {
    items.push({ kind: "header", group: g });
    g.rows.forEach((txn, i) => {
      const first = i === 0;
      const last = i === g.rows.length - 1;
      items.push({ kind: "row", txn, place: first && last ? "single" : first ? "first" : last ? "last" : "middle" });
    });
  }
  return items;
}

export default function HistoryScreen() {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const router = useRouter();
  const reduceMotion = useReduceMotion();
  const repos = useRepositories();
  const { transactions, categories, groups: groupRepo, groupExpenses } = repos;
  const { own } = useOwnCurrencies();
  const params = useLocalSearchParams<{ date?: string }>();
  const [filters, setFilters] = useState<HistoryFilters>(() => {
    const p = parseHistoryParams(params);
    return p ? { ...emptyFilters, day: p.day } : defaultFilters();
  });
  // The tab may already be mounted: a new `date` param (from the Home day popup) re-filters to that day.
  const dateParam = parseHistoryParams(params)?.day ?? null;
  const [seenDateParam, setSeenDateParam] = useState(dateParam);
  if (dateParam !== seenDateParam) {
    setSeenDateParam(dateParam);
    if (dateParam) setFilters({ ...emptyFilters, day: dateParam });
  }
  const [debouncedSearch, setDebouncedSearch] = useState(filters.search);
  const [rows, setRows] = useState<HistoryRowData[]>([]);
  // Changes only with the filter (not with delete / undo reloads), so a filter change swaps the whole list.
  const [listKey, setListKey] = useState("");
  const [cursor, setCursor] = useState<HistoryCursor | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [names, setNames] = useState<Record<string, string>>({});
  const [groupNames, setGroupNames] = useState<Record<string, string>>({});
  // Exchange rate per group id, from the same listGroups() call.
  const [groupRates, setGroupRates] = useState<Record<string, number | null>>({});
  const [unconverted, setUnconverted] = useState<Unconverted[]>([]);
  const [allCategories, setAllCategories] = useState<CategoryRow[]>([]);
  const [picker, setPicker] = useState<Picker>(null);
  const version = useExpenseChanges((s) => s.version); // reload after delete / undo
  const token = useRef(0);
  const loadingMore = useRef(false);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(filters.search), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [filters.search]);

  const effective = useMemo(() => ({ ...filters, search: debouncedSearch }), [filters, debouncedSearch]);

  // The first page goes through the query cache: Home prefetches the unfiltered one after its first paint, so the
  // first open of this tab renders from it. A focus with the same key as the last load reads nothing.
  const queryClient = useQueryClient();
  const dataVersion = useDataVersion((s) => s.version);
  const loadedKey = useRef<string | null>(null);
  useFocusEffect(
    useCallback(() => {
      const range = unconvertedRange(effective);
      const key = historyFirstKey(repoScope(repos), effective, range, dataVersion, version);
      if (loadedKey.current === key.join("|")) return;
      const mine = ++token.current;
      void queryClient
        .fetchQuery({
          queryKey: key,
          queryFn: () => loadHistoryFirst({ transactions, categories, groupRepo, groupExpenses }, effective, range),
          staleTime: 30_000,
        })
        .then(({ page, cats, gs, unc }) => {
          if (mine !== token.current) return; // a newer request replaced this one
          loadedKey.current = key.join("|");
          setRows(page.rows);
          setListKey(JSON.stringify([effective, range]));
          setUnconverted(effective.groupId ? unc.filter((u) => u.groupId === effective.groupId) : unc);
          setCursor(page.cursor);
          setGroupNames(Object.fromEntries(gs.map((g) => [g.id, g.name])));
          setGroupRates(Object.fromEntries(gs.map((g) => [g.id, g.exchange_rate ?? null])));
          setAllCategories(cats);
          setNames(Object.fromEntries(cats.map((c) => [c.id, c.name])));
          setLoaded(true);
        });
      return () => {
        token.current++;
      };
    }, [queryClient, repos, transactions, categories, groupRepo, groupExpenses, effective, version, dataVersion]),
  );

  const loadMore = useCallback(() => {
    if (!cursor || loadingMore.current) return;
    loadingMore.current = true;
    const mine = token.current;
    transactions
      .listHistoryPage(toTransactionFilter(effective), cursor, HISTORY_PAGE_SIZE)
      .then((page) => {
        if (mine !== token.current) return;
        setRows((r) => [...r, ...page.rows]);
        setCursor(page.cursor);
      })
      .finally(() => {
        loadingMore.current = false;
      });
  }, [cursor, transactions, effective]);

  const items = useMemo(() => flatten(rows), [rows]);
  const dayTotals = useMemo(() => convertDayTotals(rows, groupRates, own), [rows, groupRates, own]);
  const groupNameMap = useMemo(() => new Map(Object.entries(groupNames)), [groupNames]);
  const categoryById = useMemo(() => new Map(allCategories.map((c) => [c.id, c])), [allCategories]);
  const patch = (p: Partial<HistoryFilters>) => setFilters((f) => ({ ...f, ...p }));
  const { request: requestDelete, popup: deletePopup } = useExpenseDelete({
    onDeleted: (row) => setRows((r) => r.filter((x) => x.id !== row.id)), // optimistic: gone at once
  });
  const askDelete = useCallback(
    (t: HistoryRowData) => {
      const row: DeletableExpense = {
        id: t.id,
        group_id: t.group_id,
        title: t.note || names[t.category_id] || "",
        amount: t.amount,
      };
      void requestDelete(row);
    },
    [requestDelete, names],
  );
  const edit = useCallback(
    (id: string) => router.push({ pathname: "/transaction/new", params: { transactionId: id } }),
    [router],
  );

  const open = useCallback((id: string) => router.push(`/transaction/${id}`), [router]);
  const renderItem = useCallback(
    ({ item, index }: { item: Item; index: number }) => {
      if (item.kind === "header") {
        const g = item.group;
        return (
          <View
            testID={`history-day-${g.dayKey}`}
            style={[styles.dayHeader, index === 0 ? undefined : styles.dayGroupSpaced]}
          >
            <Text style={styles.dayLabel}>{g.label}</Text>
            <Text style={styles.dayTotal}>
              {(dayTotals.get(g.dayKey) ?? 0) > 0 ? vi.history.myShareDay(formatVnd(dayTotals.get(g.dayKey) ?? 0)) : ""}
            </Text>
          </View>
        );
      }
      return (
        <HistoryListRow
          txn={item.txn}
          place={item.place}
          categoryName={names[item.txn.category_id] ?? ""}
          categoryTile={categoryById.get(item.txn.category_id)}
          rateX10000={item.txn.group_id ? (groupRates[item.txn.group_id] ?? null) : null}
          reduceMotion={reduceMotion}
          onOpen={open}
          onEdit={edit}
          onDelete={askDelete}
        />
      );
    },
    [styles, dayTotals, names, groupRates, categoryById, reduceMotion, open, edit, askDelete],
  );

  const now = new Date();
  const customized = JSON.stringify(filters) !== JSON.stringify(defaultFilters(now));
  const dayChipLabel = filters.day ? vi.history.dayChip(`${filters.day.slice(8)}/${filters.day.slice(5, 7)}`) : null;
  const months = recentMonths(now);
  const chips: Chip[] = [
    ...(filters.day
      ? [
          {
            key: "day",
            label: `${dayChipLabel} ✕`,
            active: true,
            onPress: () => patch({ day: null, month: defaultFilters(now).month }),
          },
        ]
      : []),
    {
      key: "month",
      label: `${filters.month ? vi.history.month(monthNumber(filters.month)) : vi.history.allMonths} ▾`,
      active: filters.month !== null,
      onPress: () => setPicker("month"),
    },
    {
      key: "group",
      label: `${filters.groupId ? (groupNames[filters.groupId] ?? vi.history.groupTitle) : vi.history.allGroups} ▾`,
      active: filters.groupId !== null,
      onPress: () => setPicker("group"),
    },
    {
      key: "category",
      label: `${filters.categoryId ? (names[filters.categoryId] ?? vi.history.category) : vi.history.category} ▾`,
      active: filters.categoryId !== null,
      onPress: () => setPicker("category"),
    },
  ];

  const allOption: SheetOption = { key: ALL, label: vi.history.all, testID: "history-pick-all" };
  const pickerConfig = {
    month: {
      title: vi.history.monthTitle,
      options: [
        allOption,
        ...months.map((m) => ({
          key: m,
          label: `${vi.history.month(monthNumber(m))} / ${m.slice(0, 4)}`,
          testID: `history-pick-month-${m}`,
        })),
      ],
      selected: filters.month,
      apply: (k: string) => patch({ month: k === ALL ? null : k, day: null }),
    },
    group: {
      title: vi.history.groupTitle,
      options: [
        { key: ALL, label: vi.history.allGroups, testID: "history-pick-all" },
        ...Object.entries(groupNames).map(([id, name]) => ({
          key: id,
          label: name,
          testID: `history-pick-group-${id}`,
        })),
      ],
      selected: filters.groupId,
      apply: (k: string) => patch({ groupId: k === ALL ? null : k }),
    },
    category: {
      title: vi.history.category,
      options: [
        allOption,
        ...allCategories.map((c) => ({ key: c.id, label: c.name, testID: `history-pick-category-${c.id}` })),
      ],
      selected: filters.categoryId,
      apply: (k: string) => patch({ categoryId: k === ALL ? null : k }),
    },
  };
  const active = picker ? pickerConfig[picker] : null;

  return (
    <View style={styles.root} testID="screen-history">
      <Text style={styles.title}>{vi.history.title}</Text>
      <View style={styles.searchBox} testID="history-search-box">
        <SearchField
          iconTestID="history-search-icon"
          testID="history-search"
          placeholder={vi.history.searchPlaceholder}
          value={filters.search}
          onChangeText={(search) => patch({ search })}
          autoCorrect={false}
        />
      </View>
      <FilterChips chips={chips} showClear={customized} onClear={() => setFilters(defaultFilters(now))} />
      {loaded && unconverted.length > 0 ? (
        <View style={styles.unconverted}>
          <UnconvertedRow
            testID="history-unconverted-row"
            items={unconverted}
            groups={groupNameMap}
            own={own}
            onPress={(id) => router.push({ pathname: "/group/edit", params: { id } })}
          />
        </View>
      ) : null}
      {loaded && items.length > 0 ? (
        <Text style={styles.hint} testID="history-hint">
          {vi.history.hint}
        </Text>
      ) : null}
      {!loaded ? (
        <View style={styles.list}>
          <SkeletonList testID="history-skeleton" count={5} />
        </View>
      ) : (
        <Animated.View
          key={listKey}
          style={styles.listScroll}
          testID="history-list-swap"
          {...listSwapProps(reduceMotion)}
        >
          <LayoutAnimationConfig skipEntering skipExiting>
            <FlatList
              style={styles.listScroll}
              contentContainerStyle={styles.list}
              testID="history-list"
              data={items}
              keyExtractor={keyOf}
              onEndReached={loadMore}
              onEndReachedThreshold={0.5}
              initialNumToRender={HISTORY_INITIAL_ITEMS}
              windowSize={5}
              ListEmptyComponent={
                <Text style={styles.empty} testID="history-empty">
                  {customized ? vi.history.noMatch : vi.history.empty}
                </Text>
              }
              renderItem={renderItem}
            />
          </LayoutAnimationConfig>
        </Animated.View>
      )}
      {deletePopup}
      <SheetPicker
        visible={active !== null}
        title={active?.title ?? ""}
        options={active?.options ?? []}
        selectedKey={active?.selected ?? ALL}
        onSelect={(k) => {
          active?.apply(k);
          setPicker(null);
        }}
        onClose={() => setPicker(null)}
      />
    </View>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    root: { flex: 1, paddingTop: 56, paddingHorizontal: layout.screenPadding, backgroundColor: colors.background },
    title: { fontFamily: fontFamily.bold, fontSize: fontSize.heading, color: colors.text },
    searchBox: { marginTop: historyLayout.headerGap },
    hint: {
      marginTop: 10,
      textAlign: "center",
      fontFamily: fontFamily.regular,
      fontSize: fontSize.caption,
      color: colors.textMuted,
    },
    unconverted: { marginTop: historyLayout.headerGap },
    listScroll: { flex: 1 },
    list: { paddingTop: historyLayout.listTop, paddingBottom: layout.bottomBarClearance },
    dayGroupSpaced: { marginTop: historyLayout.dayGap },
    dayHeader: { flexDirection: "row", justifyContent: "space-between", paddingBottom: 6 },
    dayLabel: { fontFamily: fontFamily.semibold, fontSize: fontSize.caption, color: colors.textMuted },
    dayTotal: { fontFamily: fontFamily.semibold, fontSize: fontSize.caption, color: colors.textMuted },
    empty: { fontFamily: fontFamily.regular, fontSize: fontSize.body, color: colors.textMuted, paddingVertical: 24 },
  });
