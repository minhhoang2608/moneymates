import { StyleSheet, Text, View } from "react-native";

import type { TransactionRow } from "@/db/repositories";
import type { RowPlace } from "./rowPlace";
import { vi } from "@/i18n/vi";
import { categoryTileColors } from "@/lib/category/palette";
import { timeOf } from "@/lib/history";
import { currencyOf } from "@/lib/currency";
import { DualAmount } from "@/components/money/DualAmount";
import { formatMoney } from "@/lib/money";
import { fontFamily, fontSize } from "@/theme";
import { useTheme, type Theme } from "@/theme/ThemeProvider";
import { useThemedStyles } from "@/theme/useThemedStyles";

export function HistoryRow({
  txn,
  categoryName,
  categoryTile,
  groupName,
  hasReceipt,
  payerLabel,
  myShare,
  place = "single",
  rateX10000 = null,
}: {
  txn: TransactionRow;
  categoryName: string;
  /** Stored initials and colour of the category. */
  categoryTile?: { icon: string; color: string };
  groupName?: string;
  hasReceipt?: boolean;
  /** Group mode: "An trả" / "Tôi trả". */
  payerLabel?: string;
  /** Group mode: my share of the expense. */
  myShare?: number;
  /** Position inside the day card; rows after the first get a divider on top. */
  place?: RowPlace;
  /** Rate × 10 000 of the group; adds a muted ≈ VND line for foreign currencies (#878). */
  rateX10000?: number | null;
}) {
  const styles = useThemedStyles(makeStyles);
  const theme = useTheme();
  const pair = categoryTileColors(categoryTile?.color, theme);
  const title = txn.note || categoryName;
  const source = vi.history.sources[txn.source] ?? "";
  return (
    <View
      style={[styles.row, (place === "last" || place === "middle") && styles.rowDivided]}
      testID={`history-row-${txn.id}`}
    >
      <View style={[styles.badge, { backgroundColor: pair.bg }]} testID={`history-tile-${txn.id}`}>
        <Text style={[styles.badgeText, { color: pair.fg }]}>
          {categoryTile?.icon || categoryName.slice(0, 2).toLocaleUpperCase("vi") || "?"}
        </Text>
      </View>
      <View style={styles.main}>
        <Text style={styles.title} numberOfLines={1}>
          {title}
        </Text>
        <Text style={styles.sub} numberOfLines={1} testID={groupName ? `history-group-label-${txn.id}` : undefined}>
          {groupName && payerLabel
            ? `${groupName} · ${payerLabel}`
            : groupName
              ? `${categoryName} · ${vi.history.groupLabel(groupName)} · ${timeOf(txn.occurred_at)}`
              : `${categoryName} · ${source} · ${timeOf(txn.occurred_at)}`}
        </Text>
        {hasReceipt ? (
          <Text style={styles.receipt} testID={`history-receipt-${txn.id}`}>
            {vi.receipt.hasReceipt}
          </Text>
        ) : null}
      </View>
      <View style={styles.right}>
        <DualAmount
          amount={txn.amount}
          currency={txn.currency}
          rateX10000={rateX10000}
          mainStyle={styles.amount}
          testID={`history-amount-${txn.id}`}
        />
        {myShare !== undefined ? (
          <Text style={styles.share} testID={`history-share-${txn.id}`}>
            {vi.history.myShareRow(formatMoney(myShare, currencyOf(txn.currency)))}
          </Text>
        ) : null}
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
    },
    rowDivided: { borderTopWidth: 1, borderTopColor: colors.divider },
    badge: {
      width: 40,
      height: 40,
      borderRadius: 12,
      alignItems: "center",
      justifyContent: "center",
    },
    badgeText: { fontFamily: fontFamily.bold, fontSize: fontSize.secondary },
    main: { flex: 1 },
    title: { fontFamily: fontFamily.semibold, fontSize: fontSize.body, color: colors.text },
    sub: { fontFamily: fontFamily.regular, fontSize: fontSize.caption, color: colors.textMuted },
    receipt: { fontFamily: fontFamily.medium, fontSize: fontSize.caption, color: colors.primary },
    right: { alignItems: "flex-end" },
    share: { fontFamily: fontFamily.regular, fontSize: fontSize.caption, color: colors.textMuted },
    amount: { fontFamily: fontFamily.semibold, fontSize: fontSize.body, color: colors.text },
  });
