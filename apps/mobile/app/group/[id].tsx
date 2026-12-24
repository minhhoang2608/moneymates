import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useFormKeys } from "@/components/keyboard";
import { FlatList, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { ConfirmPopup } from "@/components/ConfirmPopup";
import { GradientButton } from "@/components/GradientButton";
import { PressableScale } from "@/components/PressableScale";
import { useExpenseDelete, type DeletableExpense } from "@/components/expense/useExpenseDelete";
import { SwipeableRow } from "@/components/history/SwipeableRow";
import { ChartIcon, ChevronLeftIcon, PencilIcon, SearchIcon } from "@/components/icons";

import { useRepositories } from "@/db/RepositoriesProvider";
import type { GroupExpenseListRow, GroupWithMembers } from "@/db/repositories";
import { vi } from "@/i18n/vi";
import { expenseLine } from "@/lib/group/expenseLine";
import { groupByDay } from "@/lib/history";
import { toCollectTotal } from "@/lib/group/summaryView";
import { currencyOf } from "@/lib/currency";
import { DualAmount } from "@/components/money/DualAmount";
import { formatMoney, rateLine } from "@/lib/money";
import { useExpenseChanges } from "@/stores/expenseChanges";
import { fontFamily, fontSize, layout, radii } from "@/theme";
import { useTheme, type Theme } from "@/theme/ThemeProvider";
import { useThemedStyles } from "@/theme/useThemedStyles";

const t = vi.groupDetail;

/** Expenses read per page while scrolling. */
export const GROUP_PAGE_SIZE = 30;
/** Items (expenses and day labels) mounted at first, about one and a half screens. */
export const GROUP_INITIAL_ITEMS = 15;

type Loaded = {
  group: GroupWithMembers | null;
  total: number;
  /** The pages read so far, newest first. */
  expenses: GroupExpenseListRow[];
  /** More expenses may follow the last page. */
  more: boolean;
  categoryNames: Map<string, string>;
  /** Live expenses of the whole group, whatever the filters. */
  count: number;
  /** What each member paid (whole group, whatever the filters). */
  paidBy: Map<string, number>;
  /** "Còn được nhận": the same figure as "Còn phải thu" in Tổng kết. */
  toCollect: number;
};

/** Same pause as the search box in Lịch sử. */
export const SEARCH_DEBOUNCE_MS = 150;

type Item = { kind: "day"; key: string; label: string } | { kind: "expense"; row: GroupExpenseListRow };
const keyOf = (it: Item) => (it.kind === "day" ? `d-${it.key}` : it.row.id);

function flatten(expenses: GroupExpenseListRow[]): Item[] {
  return groupByDay(expenses).flatMap((day): Item[] => [
    { kind: "day", key: day.dayKey, label: day.label },
    ...day.rows.map((row): Item => ({ kind: "expense", row })),
  ]);
}

export default function GroupDetailScreen() {
  const styles = useThemedStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const { colors, pastels } = useTheme();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const groupId = String(id);
  const { groups, groupExpenses, categories, settlements } = useRepositories();
  const [data, setData] = useState<Loaded | null>(null);
  const [search, setSearch] = useState("");
  const searchKeys = useFormKeys(["search"]);
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [payerId, setPayerId] = useState<string | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [search]);
  const filterKey = `${payerId ?? ""}|${debouncedSearch.trim()}`;
  const lastFilterKey = useRef(filterKey);
  const version = useExpenseChanges((s) => s.version); // reload after delete / Hoàn tác

  const { request: requestDelete, popup: deletePopup } = useExpenseDelete({
    onDeleted: (row) =>
      setData((d) => {
        if (!d) return d;
        const gone = d.expenses.find((e) => e.id === row.id);
        const paidBy = new Map(d.paidBy);
        if (gone?.paid_by_member_id)
          paidBy.set(gone.paid_by_member_id, (paidBy.get(gone.paid_by_member_id) ?? 0) - row.amount);
        return {
          ...d,
          expenses: d.expenses.filter((e) => e.id !== row.id),
          total: d.total - row.amount,
          count: d.count - 1,
          paidBy,
        };
      }),
  });
  // A reload (focus, delete, undo) reads as many expenses as are on screen, so the scroll position stays valid.
  const shown = useRef(0);
  const token = useRef(0);
  const loadingMore = useRef(false);

  useFocusEffect(
    useCallback(() => {
      const mine = ++token.current;
      void version;
      // A new filter starts again from the first page.
      if (lastFilterKey.current !== filterKey) {
        lastFilterKey.current = filterKey;
        shown.current = 0;
      }
      const filter = { payerMemberId: payerId ?? undefined, search: debouncedSearch };
      (async () => {
        let group: GroupWithMembers | null = null;
        try {
          group = await groups.getGroup(groupId);
        } catch {
          group = null;
        }
        const limit = Math.max(GROUP_PAGE_SIZE, shown.current);
        const meId = group?.members.find((m) => m.isMe)?.id;
        const [total, expenses, cats, spent, parts, summary] = group
          ? await Promise.all([
              groupExpenses.groupTotal(groupId),
              groupExpenses.listGroupExpenses(groupId, { offset: 0, limit }, filter),
              categories.listByKind("expense"),
              groupExpenses.spentInGroup(groupId),
              groupExpenses.spentInGroupBy(groupId, "payer"),
              settlements.getGroupSummary(groupId),
            ])
          : [0, [], [], { total: 0, count: 0 }, [], { items: [] }];
        if (mine !== token.current) return;
        shown.current = expenses.length;
        setData({
          group,
          total,
          expenses,
          more: expenses.length === limit,
          categoryNames: new Map(cats.map((c) => [c.id, c.name])),
          count: spent.count,
          paidBy: new Map(parts.map((p) => [p.key, p.total])),
          toCollect: toCollectTotal(summary, meId),
        });
      })();
      return () => {
        token.current++;
      };
    }, [groups, groupExpenses, categories, settlements, groupId, version, filterKey, payerId, debouncedSearch]),
  );

  const loaded = data?.expenses.length ?? 0;
  const more = data?.more ?? false;
  const loadMore = useCallback(() => {
    if (!more || loadingMore.current) return;
    loadingMore.current = true;
    const mine = token.current;
    groupExpenses
      .listGroupExpenses(
        groupId,
        { offset: loaded, limit: GROUP_PAGE_SIZE },
        { payerMemberId: payerId ?? undefined, search: debouncedSearch },
      )
      .then((page) => {
        if (mine !== token.current) return;
        shown.current = loaded + page.length;
        setData((d) => d && { ...d, expenses: [...d.expenses, ...page], more: page.length === GROUP_PAGE_SIZE });
      })
      .finally(() => {
        loadingMore.current = false;
      });
  }, [more, loaded, groupExpenses, groupId, payerId, debouncedSearch]);

  const [confirming, setConfirming] = useState(false);
  const deleted = useRef(false);
  const confirmDelete = () => setConfirming(true);
  const doDelete = async () => {
    await groups.deleteGroup(groupId);
    setConfirming(false);
    deleted.current = true;
  };
  // Leave only after the popup's Modal is gone (same-tick back() crashes Fabric).
  const afterPopupHidden = () => {
    if (deleted.current) router.back();
  };

  const group = data?.group ?? null;
  const cur = currencyOf(group?.currency ?? "VND");
  const rate = group?.exchange_rate ?? null;
  const items = useMemo(() => flatten(data?.expenses ?? []), [data?.expenses]);
  const members = useMemo(() => new Map(group?.members.map((m) => [m.id, m])), [group]);
  const categoryNames = data?.categoryNames;
  const edit = useCallback(
    (expenseId: string) => router.push({ pathname: "/transaction/new", params: { transactionId: expenseId } }),
    [router],
  );
  const askDelete = useCallback((row: DeletableExpense) => void requestDelete(row), [requestDelete]);
  const renderItem = useCallback(
    ({ item }: { item: Item }) => {
      if (item.kind === "day") {
        return (
          <View style={styles.cardMiddle}>
            <Text style={styles.dayLabel}>{item.label}</Text>
          </View>
        );
      }
      const { row } = item;
      const payer = row.paid_by_member_id ? members.get(row.paid_by_member_id) : undefined;
      return (
        <ExpenseRow
          row={row}
          title={row.note || categoryNames?.get(row.category_id) || ""}
          payerName={payer?.displayName ?? ""}
          payerIsMe={payer?.isMe ?? false}
          rateX10000={rate}
          onEdit={edit}
          onDelete={askDelete}
        />
      );
    },
    [styles, members, rate, categoryNames, edit, askDelete],
  );

  return (
    <View style={styles.root} testID="screen-group-detail">
      <View testID="screen-header" style={[styles.header, { paddingTop: insets.top, height: 64 + insets.top }]}>
        <PressableScale
          testID="group-back"
          accessibilityRole="button"
          accessibilityLabel={t.back}
          onPress={() => router.back()}
          style={styles.iconBtn}
        >
          <ChevronLeftIcon color={colors.text} size={22} />
        </PressableScale>
        <Text style={styles.title} numberOfLines={1}>
          {group?.name ?? ""}
        </Text>
        {group ? (
          <PressableScale
            testID="group-edit"
            accessibilityRole="button"
            accessibilityLabel={t.edit}
            onPress={() => router.push({ pathname: "/group/edit", params: { id: groupId } })}
            style={styles.iconBtn}
          >
            <PencilIcon color={colors.text} size={20} />
          </PressableScale>
        ) : null}
      </View>

      {data && !group ? (
        <Text style={styles.notFound} testID="group-not-found">
          {t.notFound}
        </Text>
      ) : null}

      {group ? (
        <>
          <FlatList
            testID="group-expenses"
            contentContainerStyle={styles.content}
            data={items}
            keyExtractor={keyOf}
            renderItem={renderItem}
            keyboardShouldPersistTaps="handled"
            onEndReached={loadMore}
            onEndReachedThreshold={0.5}
            initialNumToRender={GROUP_INITIAL_ITEMS}
            windowSize={5}
            ListHeaderComponent={
              <>
                <View style={[styles.hero, { backgroundColor: pastels.blue.bg }]} testID="group-summary-card">
                  <View style={styles.heroGrid}>
                    <View style={styles.heroCell}>
                      <Text style={styles.heroLabel}>{t.total}</Text>
                      <DualAmount
                        amount={data?.total ?? 0}
                        currency={cur.code}
                        rateX10000={rate}
                        align="left"
                        mainStyle={styles.heroTotal}
                        testID="group-total"
                      />
                      {rateLine(cur, rate) ? (
                        <Text style={styles.heroRate} testID="group-rate">
                          {rateLine(cur, rate)}
                        </Text>
                      ) : null}
                    </View>
                    <View style={styles.heroCell}>
                      <Text style={styles.heroLabel}>{t.toCollect}</Text>
                      <Text style={[styles.heroTotal, { color: colors.primary }]} testID="group-to-collect">
                        {formatMoney(data?.toCollect ?? 0, cur)}
                      </Text>
                    </View>
                  </View>
                  <GradientButton
                    testID="group-summary"
                    label={t.summary}
                    icon={<ChartIcon color={colors.onPrimary} size={18} />}
                    style={styles.primaryBtn}
                    onPress={() => router.push({ pathname: "/group/summary", params: { id: groupId } })}
                  />
                  {/* The recap exists exactly when the group has a live expense (`computeTripRecap` returns null otherwise). */}
                  {data && data.count > 0 ? (
                    <PressableScale
                      testID="group-recap"
                      accessibilityRole="button"
                      style={styles.recapLink}
                      onPress={() => router.push({ pathname: "/group/recap", params: { id: groupId } })}
                    >
                      <Text style={styles.recapText}>{t.recap}</Text>
                    </PressableScale>
                  ) : null}
                </View>
                <View style={styles.searchBox}>
                  <SearchIcon color={colors.textMuted} size={18} />
                  <TextInput
                    testID="group-search"
                    {...searchKeys.field("search", { mode: "search" })}
                    accessibilityLabel={t.search}
                    placeholder={t.search}
                    placeholderTextColor={colors.textMuted}
                    value={search}
                    onChangeText={setSearch}
                    style={styles.searchInput}
                  />
                </View>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  accessibilityLabel={t.chipsLabel}
                  testID="group-payer-chips"
                  keyboardShouldPersistTaps="handled"
                  style={styles.chipsScroll}
                  contentContainerStyle={styles.chips}
                >
                  <Chip
                    testID="group-chip-all"
                    label={t.all}
                    value={t.count(data?.count ?? 0)}
                    selected={payerId === null}
                    onPress={() => setPayerId(null)}
                  />
                  {group.members.map((m) => (
                    <Chip
                      key={m.id}
                      testID={`group-chip-${m.id}`}
                      label={m.isMe ? t.paidByMe : t.paidBy(m.displayName)}
                      value={formatMoney(data?.paidBy.get(m.id) ?? 0, cur)}
                      selected={payerId === m.id}
                      onPress={() => setPayerId(m.id)}
                    />
                  ))}
                </ScrollView>
                <View style={styles.cardTop}>
                  <Text style={styles.cardTitle}>{t.expenses}</Text>
                  {loaded === 0 && data ? (
                    <Text style={styles.empty} testID="group-expenses-empty">
                      {data.count === 0 ? t.empty : t.noMatch}
                    </Text>
                  ) : null}
                </View>
              </>
            }
            ListFooterComponent={
              <>
                <View style={styles.cardBottom} />
                {loaded > 0 ? (
                  <Text style={styles.hint} testID="group-hint">
                    {t.hint}
                  </Text>
                ) : null}
                <PressableScale
                  testID="group-delete"
                  accessibilityRole="button"
                  style={styles.delete}
                  onPress={confirmDelete}
                >
                  <Text style={styles.deleteText}>{t.delete}</Text>
                </PressableScale>
              </>
            }
          />
        </>
      ) : null}
      {deletePopup}
      <ConfirmPopup
        visible={confirming}
        testID="group-delete-popup"
        title={t.deleteTitle}
        itemName={group?.name ?? ""}
        message={t.deleteMessage}
        confirmLabel={t.confirmDelete}
        cancelLabel={t.cancel}
        onConfirm={doDelete}
        onCancel={() => setConfirming(false)}
        onHidden={afterPopupHidden}
      />
    </View>
  );
}

function Chip({
  testID,
  label,
  value,
  selected,
  onPress,
}: {
  testID: string;
  label: string;
  value: string;
  selected: boolean;
  onPress: () => void;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <PressableScale
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.chip, selected && styles.chipOn]}
    >
      <Text style={[styles.chipLabel, selected && styles.chipTextOn]}>{label}</Text>
      <Text style={[styles.chipValue, selected && styles.chipTextOn]}>{value}</Text>
    </PressableScale>
  );
}

/** One expense inside the card. Memoised, so loading a page leaves the mounted rows alone. */
const ExpenseRow = memo(function ExpenseRow({
  row,
  title,
  payerName,
  payerIsMe,
  rateX10000,
  onEdit,
  onDelete,
}: {
  row: GroupExpenseListRow;
  title: string;
  payerName: string;
  payerIsMe: boolean;
  rateX10000: number | null;
  onEdit: (id: string) => void;
  onDelete: (row: DeletableExpense) => void;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.cardMiddle}>
      <SwipeableRow
        id={row.id}
        testIDPrefix="group-expense"
        onEdit={() => onEdit(row.id)}
        onDelete={() => onDelete({ id: row.id, group_id: row.group_id, title, amount: row.amount })}
      >
        <View style={styles.row} testID={`group-expense-${row.id}`}>
          <View style={styles.rowText}>
            <Text style={styles.rowTitle}>{title}</Text>
            <Text style={styles.rowMeta}>
              {expenseLine({ payerName, payerIsMe, splitMode: row.split_mode, shareCount: row.share_count })}
            </Text>
          </View>
          <DualAmount
            amount={row.amount}
            currency={row.currency}
            rateX10000={rateX10000}
            mainStyle={styles.rowAmount}
            testID={`group-expense-amount-${row.id}`}
          />
        </View>
      </SwipeableRow>
    </View>
  );
});

const makeStyles = ({ colors, pastels }: Theme) =>
  StyleSheet.create({
    heroRate: { fontFamily: fontFamily.regular, fontSize: 12, color: colors.textMuted },
    root: { flex: 1, backgroundColor: colors.background },
    header: { height: 64, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 8 },
    iconBtn: { minWidth: 44, height: 44, alignItems: "center", justifyContent: "center" },
    title: { flex: 1, fontFamily: fontFamily.semibold, fontSize: fontSize.title, color: colors.text },
    notFound: {
      padding: 24,
      textAlign: "center",
      fontFamily: fontFamily.regular,
      fontSize: fontSize.body,
      color: colors.textMuted,
    },
    content: { paddingHorizontal: layout.screenPadding, paddingBottom: 24 + layout.mateClearance },
    hero: { borderRadius: 20, padding: 16, gap: 14 },
    heroGrid: { flexDirection: "row", gap: 12 },
    heroCell: { flex: 1, gap: 2 },
    heroLabel: { fontFamily: fontFamily.regular, fontSize: fontSize.caption, color: colors.textMuted },
    heroTotal: { fontFamily: fontFamily.bold, fontSize: 22, color: colors.text },
    primaryBtn: { height: 48, borderRadius: radii.input },
    recapLink: { minHeight: 44, alignItems: "center", justifyContent: "center" },
    recapText: { fontFamily: fontFamily.semibold, fontSize: fontSize.body, color: colors.primary },
    // The expense card is drawn by its list items: a rounded top, flat rows and a rounded bottom.
    searchBox: {
      marginTop: 14,
      height: 44,
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      paddingHorizontal: 12,
      borderRadius: radii.input,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    searchInput: {
      flex: 1,
      minWidth: 0,
      fontFamily: fontFamily.regular,
      fontSize: fontSize.body,
      color: colors.text,
      padding: 0,
    },
    chipsScroll: { marginTop: 14, marginHorizontal: -layout.screenPadding },
    chips: { gap: 8, paddingHorizontal: layout.screenPadding },
    chip: {
      minHeight: 52,
      justifyContent: "center",
      gap: 2,
      paddingVertical: 6,
      paddingHorizontal: 12,
      borderRadius: radii.input,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    chipOn: { borderWidth: 1.5, borderColor: pastels.green.fg, backgroundColor: pastels.green.bg },
    chipLabel: { fontFamily: fontFamily.regular, fontSize: fontSize.caption, color: colors.textMuted },
    chipValue: { fontFamily: fontFamily.semibold, fontSize: fontSize.body, color: colors.text },
    chipTextOn: { color: pastels.green.fg },
    hint: {
      textAlign: "center",
      paddingBottom: 12,
      fontFamily: fontFamily.regular,
      fontSize: fontSize.caption,
      color: colors.textMuted,
    },
    cardTop: {
      marginTop: 14,
      paddingTop: 4,
      paddingHorizontal: 16,
      backgroundColor: colors.surface,
      borderTopLeftRadius: radii.card,
      borderTopRightRadius: radii.card,
    },
    cardMiddle: { paddingHorizontal: 16, backgroundColor: colors.surface },
    cardBottom: {
      height: radii.card,
      marginBottom: 14,
      backgroundColor: colors.surface,
      borderBottomLeftRadius: radii.card,
      borderBottomRightRadius: radii.card,
    },
    cardTitle: { fontFamily: fontFamily.semibold, fontSize: fontSize.row, color: colors.text, paddingVertical: 12 },
    empty: {
      paddingBottom: 16,
      fontFamily: fontFamily.regular,
      fontSize: fontSize.body,
      color: colors.textMuted,
    },
    dayLabel: {
      paddingTop: 8,
      paddingBottom: 4,
      fontFamily: fontFamily.semibold,
      fontSize: fontSize.caption,
      color: colors.textMuted,
    },
    row: {
      minHeight: 60,
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      borderTopWidth: 1,
      borderTopColor: colors.divider,
      backgroundColor: colors.surface,
    },
    rowText: { flex: 1, gap: 2 },
    rowTitle: { fontFamily: fontFamily.semibold, fontSize: fontSize.body, color: colors.text },
    rowMeta: { fontFamily: fontFamily.regular, fontSize: fontSize.caption, color: colors.textMuted },
    rowAmount: { fontFamily: fontFamily.semibold, fontSize: fontSize.body, color: colors.text },
    delete: { height: 44, alignItems: "center", justifyContent: "center" },
    deleteText: { fontFamily: fontFamily.semibold, fontSize: fontSize.caption, color: colors.danger },
  });
