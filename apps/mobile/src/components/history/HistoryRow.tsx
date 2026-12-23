import { StyleSheet, Text, View } from "react-native";

import type { TransactionRow } from "@/db/repositories";
import { vi } from "@/i18n/vi";
import { categoryTileColors } from "@/lib/category/palette";
import { timeOf } from "@/lib/history";
import { signedAmountLabel } from "@/lib/transaction/form";
import { formatVnd } from "@/lib/money";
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
}) {
  const styles = useThemedStyles(makeStyles);
  const theme = useTheme();
  const { colors } = theme;
  const pair = categoryTileColors(categoryTile?.color, theme);
  const title = txn.note || categoryName;
  const source = vi.history.sources[txn.source] ?? "";
  return (
    <View style={styles.row} testID={`history-row-${txn.id}`}>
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
        <Text style={[styles.amount, { color: txn.type === "expense" ? colors.danger : colors.primary }]}>
          {signedAmountLabel(txn.type, txn.amount)}
        </Text>
        {myShare !== undefined ? (
          <Text style={styles.share} testID={`history-share-${txn.id}`}>
            {vi.history.myShareRow(formatVnd(myShare))}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    row: {
      minHeight: 60,
      flexDirection: "row",
      alignItems: "center",
      paddingVertical: 8,
      paddingHorizontal: 4,
      backgroundColor: colors.background,
      borderBottomWidth: 1,
      borderBottomColor: colors.divider,
    },
    badge: {
      width: 40,
      height: 40,
      borderRadius: 12,
      alignItems: "center",
      justifyContent: "center",
    },
    badgeText: { fontFamily: fontFamily.bold, fontSize: fontSize.secondary },
    main: { flex: 1, paddingHorizontal: 12 },
    title: { fontFamily: fontFamily.semibold, fontSize: fontSize.body, color: colors.text },
    sub: { fontFamily: fontFamily.regular, fontSize: fontSize.caption, color: colors.textMuted },
    receipt: { fontFamily: fontFamily.medium, fontSize: fontSize.caption, color: colors.primary },
    right: { alignItems: "flex-end" },
    share: { fontFamily: fontFamily.regular, fontSize: fontSize.caption, color: colors.textMuted },
    amount: { fontFamily: fontFamily.bold, fontSize: fontSize.row },
  });
