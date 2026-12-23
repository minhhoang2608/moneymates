import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { memo, useCallback, useMemo, useRef, useState } from "react";
import { FlatList, StyleSheet, Text, View } from "react-native";
import { ConfirmPopup } from "@/components/ConfirmPopup";
import { GradientButton } from "@/components/GradientButton";
import { PressableScale } from "@/components/PressableScale";
import { useExpenseDelete, type DeletableExpense } from "@/components/expense/useExpenseDelete";
import { SwipeableRow } from "@/components/history/SwipeableRow";

import { useRepositories } from "@/db/RepositoriesProvider";
import type { GroupExpenseListRow, GroupWithMembers } from "@/db/repositories";
import { useMateFooter } from "@/stores/mateLayout";
import { vi } from "@/i18n/vi";
import { expenseLine } from "@/lib/group/expenseLine";
import { groupByDay } from "@/lib/history";
import { formatVnd } from "@/lib/money";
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
};

type Item = { kind: "day"; key: string; label: string } | { kind: "expense"; row: GroupExpenseListRow };
const keyOf = (it: Item) => (it.kind === "day" ? `d-${it.key}` : it.row.id);

function flatten(expenses: GroupExpenseListRow[]): Item[] {
  return groupByDay(expenses).flatMap((day): Item[] => [
    { kind: "day", key: day.dayKey, label: day.label },
    ...day.rows.map((row): Item => ({ kind: "expense", row })),
  ]);
}

export default function GroupDetailScreen() {
  const onFooterLayout = useMateFooter();
  const styles = useThemedStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const groupId = String(id);
  const { groups, groupExpenses, categories } = useRepositories();
  const [data, setData] = useState<Loaded | null>(null);
  const version = useExpenseChanges((s) => s.version); // reload after delete / Hoàn tác

  const { request: requestDelete, popup: deletePopup } = useExpenseDelete({
    onDeleted: (row) =>
      setData((d) =>
        d ? { ...d, expenses: d.expenses.filter((e) => e.id !== row.id), total: d.total - row.amount } : d,
      ),
  });
  // A reload (focus, delete, undo) reads as many expenses as are on screen, so the scroll position stays valid.
  const shown = useRef(0);
  const token = useRef(0);
  const loadingMore = useRef(false);

  useFocusEffect(
    useCallback(() => {
      const mine = ++token.current;
      void version;
      (async () => {
        let group: GroupWithMembers | null = null;
        try {
          group = await groups.getGroup(groupId);
        } catch {
          group = null;
        }
        const limit = Math.max(GROUP_PAGE_SIZE, shown.current);
        const [total, expenses, cats] = group
          ? await Promise.all([
              groupExpenses.groupTotal(groupId),
              groupExpenses.listGroupExpenses(groupId, { offset: 0, limit }),
              categories.listByKind("expense"),
            ])
          : [0, [], []];
        if (mine !== token.current) return;
        shown.current = expenses.length;
        setData({
          group,
          total,
          expenses,
          more: expenses.length === limit,
          categoryNames: new Map(cats.map((c) => [c.id, c.name])),
        });
      })();
      return () => {
        token.current++;
      };
    }, [groups, groupExpenses, categories, groupId, version]),
  );

  const loaded = data?.expenses.length ?? 0;
  const more = data?.more ?? false;
  const loadMore = useCallback(() => {
    if (!more || loadingMore.current) return;
    loadingMore.current = true;
    const mine = token.current;
    groupExpenses
      .listGroupExpenses(groupId, { offset: loaded, limit: GROUP_PAGE_SIZE })
      .then((page) => {
        if (mine !== token.current) return;
        shown.current = loaded + page.length;
        setData((d) => d && { ...d, expenses: [...d.expenses, ...page], more: page.length === GROUP_PAGE_SIZE });
      })
      .finally(() => {
        loadingMore.current = false;
      });
  }, [more, loaded, groupExpenses, groupId]);

  const [confirming, setConfirming] = useState(false);
  const confirmDelete = () => setConfirming(true);
  const doDelete = async () => {
    await groups.deleteGroup(groupId);
    setConfirming(false);
    router.back();
  };

  const group = data?.group ?? null;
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
          onEdit={edit}
          onDelete={askDelete}
        />
      );
    },
    [styles, members, categoryNames, edit, askDelete],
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
          <Text style={styles.backText}>‹</Text>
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
            <Text style={styles.editText}>{vi.detail.edit}</Text>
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
            testID="group-expense-list"
            contentContainerStyle={styles.content}
            data={items}
            keyExtractor={keyOf}
            renderItem={renderItem}
            onEndReached={loadMore}
            onEndReachedThreshold={0.5}
            initialNumToRender={GROUP_INITIAL_ITEMS}
            windowSize={5}
            ListHeaderComponent={
              <>
                <View style={styles.hero}>
                  <Text style={styles.heroLabel}>{t.total}</Text>
                  <Text style={styles.heroTotal} testID="group-total">
                    {formatVnd(data?.total ?? 0)}
                  </Text>
                  <GradientButton
                    testID="group-summary"
                    label={t.summary}
                    style={styles.primaryBtn}
                    onPress={() => router.push({ pathname: "/group/summary", params: { id: groupId } })}
                  />
                  {/* The recap exists exactly when the group has a live expense (`computeTripRecap` returns null otherwise). */}
                  {data && data.expenses.length > 0 ? (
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
                <View style={styles.cardTop}>
                  <Text style={styles.cardTitle}>{t.expenses}</Text>
                  {loaded === 0 ? (
                    <Text style={styles.empty} testID="group-expenses-empty">
                      {t.empty}
                    </Text>
                  ) : null}
                </View>
              </>
            }
            ListFooterComponent={
              <>
                <View style={styles.cardBottom} />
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
          <View style={styles.footer} onLayout={onFooterLayout}>
            <PressableScale
              testID="group-add-expense"
              accessibilityRole="button"
              style={styles.outlineBtn}
              onPress={() => router.push({ pathname: "/transaction/new", params: { groupId } })}
            >
              <Text style={styles.outlineText}>{t.addExpense}</Text>
            </PressableScale>
          </View>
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
      />
    </View>
  );
}

/** One expense inside the card. Memoised, so loading a page leaves the mounted rows alone. */
const ExpenseRow = memo(function ExpenseRow({
  row,
  title,
  payerName,
  payerIsMe,
  onEdit,
  onDelete,
}: {
  row: GroupExpenseListRow;
  title: string;
  payerName: string;
  payerIsMe: boolean;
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
          <Text style={styles.rowAmount}>{formatVnd(row.amount)}</Text>
        </View>
      </SwipeableRow>
    </View>
  );
});

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.background },
    header: { height: 64, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 8 },
    iconBtn: { minWidth: 44, height: 44, alignItems: "center", justifyContent: "center" },
    backText: { fontFamily: fontFamily.semibold, fontSize: 28, color: colors.text },
    editText: { fontFamily: fontFamily.semibold, fontSize: fontSize.row, color: colors.primary },
    title: { flex: 1, fontFamily: fontFamily.semibold, fontSize: fontSize.title, color: colors.text },
    notFound: {
      padding: 24,
      textAlign: "center",
      fontFamily: fontFamily.regular,
      fontSize: fontSize.body,
      color: colors.textMuted,
    },
    content: { paddingHorizontal: layout.screenPadding, paddingBottom: 140 + layout.mateClearance },
    hero: { backgroundColor: colors.surface, borderRadius: radii.profileCard, padding: 16, gap: 8 },
    heroLabel: { fontFamily: fontFamily.regular, fontSize: fontSize.caption, color: colors.textMuted },
    heroTotal: { fontFamily: fontFamily.bold, fontSize: 22, color: colors.text, marginBottom: 6 },
    primaryBtn: { height: 48, borderRadius: radii.input },
    recapLink: { minHeight: 44, alignItems: "center", justifyContent: "center" },
    recapText: { fontFamily: fontFamily.semibold, fontSize: fontSize.body, color: colors.primary },
    // The expense card is drawn by its list items: a rounded top, flat rows and a rounded bottom.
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
    delete: { height: 48, alignItems: "center", justifyContent: "center" },
    deleteText: { fontFamily: fontFamily.semibold, fontSize: fontSize.row, color: colors.danger },
    footer: {
      position: "absolute",
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: colors.surface,
      borderTopWidth: 1,
      borderTopColor: colors.divider,
      paddingHorizontal: 20,
      paddingTop: 12,
      paddingBottom: 28,
    },
    outlineBtn: {
      height: 52,
      borderRadius: radii.button,
      borderWidth: 1.5,
      borderColor: colors.primary,
      alignItems: "center",
      justifyContent: "center",
    },
    outlineText: { fontFamily: fontFamily.semibold, fontSize: fontSize.row, color: colors.primary },
  });
