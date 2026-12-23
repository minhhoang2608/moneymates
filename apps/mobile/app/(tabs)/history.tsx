import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FlatList, StyleSheet, Text, TextInput, View } from "react-native";
import Animated from "react-native-reanimated";

import { PressableScale } from "@/components/PressableScale";
import { SkeletonList } from "@/components/Skeleton";
import { FilterChips, type Chip } from "@/components/history/FilterChips";
import { HistoryRow } from "@/components/history/HistoryRow";
import { SwipeableRow } from "@/components/history/SwipeableRow";
import { useExpenseDelete, type DeletableExpense } from "@/components/expense/useExpenseDelete";
import { SheetPicker, type SheetOption } from "@/components/transaction/SheetPicker";
import { useRepositories } from "@/db/RepositoriesProvider";
import type { CategoryRow, HistoryCursor, HistoryRowData } from "@/db/repositories";
import { vi } from "@/i18n/vi";
import {
  defaultFilters,
  emptyFilters,
  groupByDay,
  type DayGroup,
  isFiltered,
  monthNumber,
  parseHistoryParams,
  recentMonths,
  toTransactionFilter,
  type HistoryFilters,
} from "@/lib/history";
import { formatVnd } from "@/lib/money";
import { motionProps, useReduceMotion } from "@/lib/motion";
import { useExpenseChanges } from "@/stores/expenseChanges";
import { fontFamily, fontSize, layout, radii } from "@/theme";
import { useTheme, type Theme } from "@/theme/ThemeProvider";
import { useThemedStyles } from "@/theme/useThemedStyles";

export const historyLayout = { headerGap: 12, listTop: 12, dayGap: 14 } as const;

const ALL = "__all__";
type Picker = "month" | "group" | "category" | null;
const PAGE_SIZE = 30;
const SEARCH_DEBOUNCE_MS = 150;

type Item = { kind: "header"; group: DayGroup<HistoryRowData> } | { kind: "row"; txn: HistoryRowData };

function flatten(rows: HistoryRowData[]): Item[] {
  const items: Item[] = [];
  for (const g of groupByDay(rows)) {
    items.push({ kind: "header", group: g });
    for (const txn of g.rows) items.push({ kind: "row", txn });
  }
  return items;
}

export default function HistoryScreen() {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const router = useRouter();
  const reduceMotion = useReduceMotion();
  const { transactions, categories, groups: groupRepo } = useRepositories();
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
  const [cursor, setCursor] = useState<HistoryCursor | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [names, setNames] = useState<Record<string, string>>({});
  const [groupNames, setGroupNames] = useState<Record<string, string>>({});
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

  useFocusEffect(
    useCallback(() => {
      const mine = ++token.current;
      void version; // reload after delete / undo
      Promise.all([
        transactions.listHistoryPage(toTransactionFilter(effective), null, PAGE_SIZE),
        categories.listByKind("expense"),
        groupRepo.listGroups(),
      ]).then(([page, cats, gs]) => {
        if (mine !== token.current) return; // a newer request replaced this one
        setRows(page.rows);
        setCursor(page.cursor);
        setGroupNames(Object.fromEntries(gs.map((g) => [g.id, g.name])));
        setAllCategories(cats);
        setNames(Object.fromEntries(cats.map((c) => [c.id, c.name])));
        setLoaded(true);
      });
      return () => {
        token.current++;
      };
    }, [transactions, categories, groupRepo, effective, version]),
  );

  const loadMore = useCallback(() => {
    if (!cursor || loadingMore.current) return;
    loadingMore.current = true;
    const mine = token.current;
    transactions
      .listHistoryPage(toTransactionFilter(effective), cursor, PAGE_SIZE)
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
      <TextInput
        testID="history-search"
        style={styles.search}
        placeholder={vi.history.searchPlaceholder}
        placeholderTextColor={colors.textMuted}
        value={filters.search}
        onChangeText={(search) => patch({ search })}
        autoCorrect={false}
      />
      <FilterChips chips={chips} showClear={isFiltered(filters)} onClear={() => setFilters(emptyFilters)} />
      {!loaded ? (
        <View style={styles.list}>
          <SkeletonList testID="history-skeleton" count={5} />
        </View>
      ) : (
        <FlatList
          style={styles.listScroll}
          contentContainerStyle={styles.list}
          testID="history-list"
          data={items}
          keyExtractor={(it) => (it.kind === "header" ? `h-${it.group.dayKey}` : it.txn.id)}
          onEndReached={loadMore}
          onEndReachedThreshold={0.5}
          initialNumToRender={15}
          windowSize={7}
          ListEmptyComponent={
            <Text style={styles.empty} testID="history-empty">
              {customized ? vi.history.noMatch : vi.history.empty}
            </Text>
          }
          renderItem={({ item, index }) => {
            if (item.kind === "header") {
              const g = item.group;
              return (
                <View
                  testID={`history-day-${g.dayKey}`}
                  style={[styles.dayHeader, index === 0 ? undefined : styles.dayGroupSpaced]}
                >
                  <Text style={styles.dayLabel}>{g.label}</Text>
                  <Text style={styles.dayTotal}>
                    {g.expenseTotal > 0 ? vi.history.myShareDay(formatVnd(g.expenseTotal)) : ""}
                  </Text>
                </View>
              );
            }
            const t = item.txn;
            return (
              <Animated.View testID={`history-row-anim-${t.id}`} {...motionProps(reduceMotion)}>
                <SwipeableRow id={t.id} onEdit={() => edit(t.id)} onDelete={() => askDelete(t)}>
                  <PressableScale testID={`history-open-${t.id}`} onPress={() => router.push(`/transaction/${t.id}`)}>
                    <HistoryRow
                      txn={t}
                      categoryName={names[t.category_id] ?? ""}
                      categoryTile={categoryById.get(t.category_id)}
                      hasReceipt={t.hasReceipt}
                      groupName={t.group_id ? groupNames[t.group_id] : undefined}
                      payerLabel={t.payerName ? vi.history.paidBy(t.payerName) : undefined}
                      myShare={t.my_share}
                    />
                  </PressableScale>
                </SwipeableRow>
              </Animated.View>
            );
          }}
        />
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
    search: {
      marginTop: historyLayout.headerGap,
      height: 44,
      paddingHorizontal: 14,
      borderRadius: radii.input,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      fontFamily: fontFamily.regular,
      fontSize: fontSize.body,
      color: colors.text,
    },
    listScroll: { flex: 1 },
    list: { paddingTop: historyLayout.listTop, paddingBottom: layout.bottomBarClearance },
    dayGroupSpaced: { marginTop: historyLayout.dayGap },
    dayHeader: { flexDirection: "row", justifyContent: "space-between", paddingBottom: 6 },
    dayLabel: { fontFamily: fontFamily.semibold, fontSize: fontSize.secondary, color: colors.textMuted },
    dayTotal: { fontFamily: fontFamily.regular, fontSize: fontSize.caption, color: colors.textMuted },
    empty: { fontFamily: fontFamily.regular, fontSize: fontSize.body, color: colors.textMuted, paddingVertical: 24 },
  });
