import { StyleSheet, Text, View } from "react-native";

import { vi } from "@/i18n/vi";
import { categoryTileColors } from "@/lib/category/palette";
import { currencyOf, type Currency } from "@/lib/currency";
import { formatMoney, formatVnd, vndLine } from "@/lib/money";
import type { GroupFx } from "@/lib/stats/dayPopup";
import type { OverviewExpense } from "@/lib/stats/loadOverview";
import { fontFamily, fontSize } from "@/theme";
import { useTheme, type Theme } from "@/theme/ThemeProvider";
import { useThemedStyles } from "@/theme/useThemedStyles";

/** One row of "Khoản chi gần đây": the full amount, with my share under it. */
export function RecentExpenseRow({
  expense,
  fx,
  own,
}: {
  expense: OverviewExpense;
  /** Group id → currency and rate. Rows of groups missing here are shown as VND. */
  fx?: ReadonlyMap<string, GroupFx>;
  own?: readonly Currency[];
}) {
  const styles = useThemedStyles(makeStyles);
  const { id, title, amount, myShare, groupName, payerName, category } = expense;
  const g = expense.groupId ? fx?.get(expense.groupId) : undefined;
  const cur = currencyOf(g?.currency ?? "VND", own);
  const foreign = cur.code !== "VND";
  const money = (n: number) => (foreign ? formatMoney(n, cur) : formatVnd(n));
  const vnd = foreign ? vndLine(amount, cur, g?.rate) : null;
  const tile = categoryTileColors(category?.color, useTheme());
  return (
    <View style={styles.row} testID={`recent-expense-${id}`}>
      <View style={[styles.tile, { backgroundColor: tile.bg }]} testID={`recent-tile-${id}`}>
        <Text style={[styles.tileText, { color: tile.fg }]}>{category?.icon ?? "?"}</Text>
      </View>
      <View style={styles.main}>
        <Text style={styles.title} numberOfLines={1}>
          {title}
        </Text>
        <Text style={styles.sub} numberOfLines={1} testID={`recent-sub-${id}`}>
          {`${groupName} · ${vi.history.paidBy(payerName)}`}
        </Text>
      </View>
      <View style={styles.amounts}>
        <Text style={styles.amount}>{money(amount)}</Text>
        {vnd ? (
          <Text style={styles.sub} testID={`recent-vnd-${id}`}>
            {vnd}
          </Text>
        ) : null}
        <Text style={styles.sub} testID={`recent-share-${id}`}>
          {vi.overview.recentShare(money(myShare))}
        </Text>
      </View>
    </View>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    row: {
      minHeight: 62,
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingVertical: 8,
      borderTopWidth: 1,
      borderTopColor: colors.divider,
    },
    tile: { width: 40, height: 40, borderRadius: 12, alignItems: "center", justifyContent: "center" },
    tileText: { fontFamily: fontFamily.bold, fontSize: fontSize.secondary },
    main: { flex: 1, minWidth: 0, gap: 2 },
    title: { fontFamily: fontFamily.semibold, fontSize: fontSize.body, color: colors.text },
    sub: { fontFamily: fontFamily.regular, fontSize: fontSize.caption, color: colors.textMuted },
    amounts: { alignItems: "flex-end", gap: 2 },
    amount: { fontFamily: fontFamily.semibold, fontSize: fontSize.body, color: colors.text },
  });
