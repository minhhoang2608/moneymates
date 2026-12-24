import { ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";

import { AnimatedSheet } from "@/components/AnimatedSheet";
import { PressableScale } from "@/components/PressableScale";
import { ChevronLeftIcon, ChevronRightIcon, CloseIcon } from "@/components/icons";
import type { TransactionWithReceiptFlag } from "@/db/repositories/transactionRepository";
import { vi } from "@/i18n/vi";
import { categoryTileColors } from "@/lib/category/palette";
import { UnconvertedRow } from "@/components/summary/UnconvertedRow";
import { currencyOf, type Currency } from "@/lib/currency";
import { formatMoney, vndLine } from "@/lib/money";
import { formatVnd } from "@/lib/money/formatVnd";
import { dayFxSummary, type GroupFx, formatDayTitle, shiftLocalDate } from "@/lib/stats/dayPopup";
import { fontFamily, radii } from "@/theme";
import { useTheme, type Theme } from "@/theme/ThemeProvider";
import { useThemedStyles } from "@/theme/useThemedStyles";

const NO_FX: ReadonlyMap<string, GroupFx> = new Map();

/** Pixel cap: a percentage maxHeight resolves against the auto-height sheet wrapper and squeezes the list to one row. */
export function daySheetMaxHeight(windowHeight: number): number {
  return Math.round(windowHeight * 0.8);
}

/** Bottom sheet with the group expenses of one day (my share), prev/next day, and links to History / add. */
export function DaySheet({
  date,
  rows,
  loaded,
  groupNames,
  categoryNames,
  categoryTiles = {},
  payers = {},
  groupFx = NO_FX,
  own,
  onAddRate,
  onChangeDate,
  onClose,
  onOpenExpense,
  onOpenHistory,
  onAdd,
}: {
  date: string | null;
  rows: TransactionWithReceiptFlag[];
  loaded: boolean;
  groupNames: Record<string, string>;
  categoryNames: Record<string, string>;
  categoryTiles?: Record<string, { icon: string; color: string }>;
  /** Member id → payer label ("Tôi" for me). */
  payers?: Record<string, string>;
  /** Group id → currency and rate; rows of groups missing here are shown as VND. */
  groupFx?: ReadonlyMap<string, GroupFx>;
  own?: readonly Currency[];
  /** Opens Sửa nhóm of the group to add a rate. */
  onAddRate?: (groupId: string) => void;
  onChangeDate: (date: string) => void;
  onClose: () => void;
  onOpenExpense: (id: string) => void;
  onOpenHistory: (date: string) => void;
  onAdd: (date: string) => void;
}) {
  const styles = useThemedStyles(makeStyles);
  const theme = useTheme();
  const { height } = useWindowDimensions();
  const { colors } = theme;
  // Keep the last date while the exit animation runs.
  const shown = date ?? "1970-01-01";
  const title = formatDayTitle(shown);
  const { myShare, count, unconverted } = dayFxSummary(rows, groupFx, own);
  const groupNameMap = new Map([...groupFx].map(([id, g]) => [id, g.name]));
  const empty = loaded && count === 0;

  return (
    <AnimatedSheet
      visible={date !== null}
      onClose={onClose}
      variant="sheet"
      testID="day-sheet"
      backdropLabel={vi.daySheet.close}
    >
      <View
        testID="day-sheet-panel"
        style={[styles.sheet, { maxHeight: daySheetMaxHeight(height) }]}
        accessibilityViewIsModal
        accessibilityLabel={vi.daySheet.dialog(title)}
      >
        <View style={styles.head}>
          <View style={styles.titleBox}>
            <Text style={styles.title} accessibilityRole="header" testID="day-sheet-title">
              {title}
            </Text>
            {!empty && count > 0 ? (
              <Text style={styles.summary} testID="day-sheet-summary">
                {vi.daySheet.summaryPrefix}
                <Text style={styles.summaryAmount} testID="day-sheet-summary-amount">
                  {formatVnd(myShare)}
                </Text>
                {vi.daySheet.summaryCount(count)}
              </Text>
            ) : null}
            {!empty && unconverted.length > 0 ? (
              <View style={styles.unconverted}>
                <UnconvertedRow
                  testID="day-sheet-unconverted-row"
                  items={unconverted}
                  groups={groupNameMap}
                  own={own}
                  onPress={(id) => onAddRate?.(id)}
                />
              </View>
            ) : null}
          </View>
          <PressableScale
            testID="day-sheet-prev"
            accessibilityRole="button"
            accessibilityLabel={vi.daySheet.previousDay}
            onPress={() => onChangeDate(shiftLocalDate(shown, -1))}
            style={styles.round}
          >
            <ChevronLeftIcon color={colors.text} size={20} />
          </PressableScale>
          <PressableScale
            testID="day-sheet-next"
            accessibilityRole="button"
            accessibilityLabel={vi.daySheet.nextDay}
            onPress={() => onChangeDate(shiftLocalDate(shown, 1))}
            style={styles.round}
          >
            <ChevronRightIcon color={colors.text} size={20} />
          </PressableScale>
          <PressableScale
            testID="day-sheet-close"
            accessibilityRole="button"
            accessibilityLabel={vi.daySheet.close}
            onPress={onClose}
            style={styles.round}
          >
            <CloseIcon color={colors.text} size={18} />
          </PressableScale>
        </View>

        {empty ? (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyText} testID="day-sheet-empty">
              {vi.daySheet.empty}
            </Text>
            <PressableScale
              testID="day-sheet-add"
              accessibilityRole="button"
              onPress={() => onAdd(shown)}
              style={styles.outline}
            >
              <Text style={styles.outlineText}>{vi.daySheet.add}</Text>
            </PressableScale>
          </View>
        ) : (
          <>
            <ScrollView style={styles.list} testID="day-sheet-list">
              {rows.map((r) => {
                const category = categoryNames[r.category_id] ?? "";
                const group = r.group_id ? groupNames[r.group_id] : undefined;
                const payer = r.paid_by_member_id ? payers[r.paid_by_member_id] : undefined;
                const sub = group && payer ? `${group} · ${vi.history.paidBy(payer)}` : group;
                const tile = categoryTiles[r.category_id];
                const fx = r.group_id ? groupFx.get(r.group_id) : undefined;
                const cur = currencyOf(fx?.currency ?? "VND", own);
                const foreign = cur.code !== "VND";
                const money = (n: number) => (foreign ? formatMoney(n, cur) : formatVnd(n));
                const pair = categoryTileColors(tile?.color, theme);
                return (
                  <PressableScale
                    key={r.id}
                    testID={`day-sheet-row-${r.id}`}
                    accessibilityRole="button"
                    onPress={() => onOpenExpense(r.id)}
                    style={styles.row}
                  >
                    <View style={[styles.tile, { backgroundColor: pair.bg }]} testID={`day-sheet-tile-${r.id}`}>
                      <Text style={[styles.tileText, { color: pair.fg }]}>
                        {tile?.icon || category.slice(0, 2).toLocaleUpperCase("vi")}
                      </Text>
                    </View>
                    <View style={styles.rowMain}>
                      <Text style={styles.rowTitle} numberOfLines={1}>
                        {r.note || category}
                      </Text>
                      {sub ? (
                        <Text style={styles.rowSub} numberOfLines={1} testID={`day-sheet-sub-${r.id}`}>
                          {sub}
                        </Text>
                      ) : null}
                    </View>
                    <View style={styles.rowAmounts}>
                      <Text style={styles.rowAmount}>{money(r.amount)}</Text>
                      {foreign && vndLine(r.amount, cur, fx?.rate) ? (
                        <Text style={styles.rowSub} testID={`day-sheet-vnd-${r.id}`}>
                          {vndLine(r.amount, cur, fx?.rate)}
                        </Text>
                      ) : null}
                      <Text style={styles.rowSub}>{vi.daySheet.rowShare(money(r.my_share))}</Text>
                    </View>
                  </PressableScale>
                );
              })}
            </ScrollView>
            <PressableScale
              testID="day-sheet-history"
              accessibilityRole="button"
              onPress={() => onOpenHistory(shown)}
              style={styles.outline}
            >
              <Text style={styles.outlineText}>{vi.daySheet.openHistory}</Text>
            </PressableScale>
          </>
        )}
      </View>
    </AnimatedSheet>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    sheet: {
      backgroundColor: colors.surface,
      borderTopLeftRadius: radii.sheet,
      borderTopRightRadius: radii.sheet,
      paddingTop: 18,
      paddingHorizontal: 20,
      paddingBottom: 28,
      gap: 12,
    },
    head: { flexDirection: "row", alignItems: "center", gap: 8 },
    titleBox: { flex: 1, gap: 2 },
    unconverted: { marginTop: 6 },
    title: { fontFamily: fontFamily.bold, fontSize: 17, color: colors.text },
    summary: { fontFamily: fontFamily.regular, fontSize: 13, color: colors.textMuted },
    summaryAmount: { fontFamily: fontFamily.bold, color: colors.primary },
    round: {
      width: 44,
      height: 44,
      borderRadius: 22,
      backgroundColor: colors.segmentBg,
      alignItems: "center",
      justifyContent: "center",
    },
    list: { flexGrow: 0, flexShrink: 1 },
    row: {
      minHeight: 62,
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      borderTopWidth: 1,
      borderTopColor: colors.divider,
    },
    tile: {
      width: 40,
      height: 40,
      borderRadius: 12,
      alignItems: "center",
      justifyContent: "center",
    },
    tileText: { fontFamily: fontFamily.bold, fontSize: 13 },
    rowMain: { flex: 1, gap: 2 },
    rowTitle: { fontFamily: fontFamily.semibold, fontSize: 15, color: colors.text },
    rowSub: { fontFamily: fontFamily.regular, fontSize: 12, color: colors.textMuted },
    rowAmounts: { alignItems: "flex-end", gap: 2 },
    rowAmount: { fontFamily: fontFamily.bold, fontSize: 15, color: colors.text },
    outline: {
      height: 48,
      borderRadius: 14,
      borderWidth: 1.5,
      borderColor: colors.primary,
      alignItems: "center",
      justifyContent: "center",
    },
    outlineText: { fontFamily: fontFamily.semibold, fontSize: 15, color: colors.primary },
    emptyBox: { gap: 14, paddingVertical: 8 },
    emptyText: { fontFamily: fontFamily.regular, fontSize: 15, color: colors.textMuted, textAlign: "center" },
  });
