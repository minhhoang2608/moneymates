import { StyleSheet, Text, View } from "react-native";
import { PressableScale } from "@/components/PressableScale";
import { QrIcon } from "@/components/icons";

import { vi } from "@/i18n/vi";
import type { SummaryItemView } from "@/lib/group/summaryView";
import { fontFamily, fontSize, radii } from "@/theme";
import type { Theme } from "@/theme/ThemeProvider";
import { useTheme } from "@/theme/ThemeProvider";
import { useThemedStyles } from "@/theme/useThemedStyles";

const t = vi.groupSummary;

/**
 * One settlement line. Open: remaining amount with QR (only when the member pays me) and "Đã trả". Partly paid: a
 * second line with what was paid and "Hoàn tác". Cleared: struck through with the date and "Hoàn tác".
 */
export function SettlementRow({
  item,
  last,
  onQr,
  onMarkPaid,
  onUndo,
  locked = false,
}: {
  item: SummaryItemView;
  last: boolean;
  onQr: () => void;
  onMarkPaid: () => void;
  onUndo: (paymentId: string) => void;
  /** No rate yet: show the amount only, without the QR and "Đã trả" buttons. */
  locked?: boolean;
}) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const { lastPaymentId } = item;
  const caption = item.paidCaption ? (
    <Text style={styles.caption} testID={`settle-paid-${item.memberId}`}>
      {item.paidCaption}
    </Text>
  ) : null;
  const undo = lastPaymentId ? (
    <PressableScale
      testID={`undo-paid-${item.memberId}`}
      accessibilityRole="button"
      accessibilityLabel={`${t.undo}: ${item.label}`}
      hitSlop={4}
      style={styles.outlineBtn}
      onPress={() => onUndo(lastPaymentId)}
    >
      <Text style={styles.undoText}>{t.undo}</Text>
    </PressableScale>
  ) : null;

  if (item.fullyPaid) {
    return (
      <View style={[styles.item, styles.row, !last && styles.border]} testID={`settle-item-${item.memberId}`}>
        <View style={styles.text}>
          <Text style={[styles.label, styles.done]}>{item.label}</Text>
          {caption}
        </View>
        {undo}
      </View>
    );
  }
  return (
    <View style={[styles.item, !last && styles.border]} testID={`settle-item-${item.memberId}`}>
      <View style={styles.row}>
        <View style={styles.text}>
          <Text style={styles.label}>{item.label}</Text>
          {item.originalLine ? (
            <Text style={styles.original} testID={`settle-original-${item.memberId}`}>
              {item.originalLine}
            </Text>
          ) : null}
        </View>
        {item.hasQr && !locked ? (
          <PressableScale
            testID={`qr-${item.memberId}`}
            accessibilityRole="button"
            hitSlop={4}
            style={styles.qrBtn}
            onPress={onQr}
          >
            <QrIcon color={colors.primary} size={16} />
            <Text style={styles.qrText}>{t.qr}</Text>
          </PressableScale>
        ) : null}
        {locked ? null : (
          <PressableScale
            testID={`mark-paid-${item.memberId}`}
            accessibilityRole="button"
            hitSlop={4}
            style={styles.outlineBtn}
            onPress={onMarkPaid}
          >
            <Text style={styles.paidText}>{t.markPaid}</Text>
          </PressableScale>
        )}
      </View>
      {caption ? (
        <View style={[styles.row, styles.paidRow]}>
          <View style={styles.text}>{caption}</View>
          {undo}
        </View>
      ) : null}
    </View>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    item: { minHeight: 60, justifyContent: "center" },
    row: { minHeight: 60, flexDirection: "row", alignItems: "center", gap: 8 },
    paidRow: { minHeight: 36, paddingBottom: 12 },
    border: { borderBottomWidth: 1, borderBottomColor: colors.divider },
    text: { flex: 1, gap: 2 },
    label: { fontFamily: fontFamily.semibold, fontSize: fontSize.body, color: colors.text },
    original: { fontFamily: fontFamily.regular, fontSize: fontSize.caption, color: colors.textMuted },
    done: { color: colors.textMuted, textDecorationLine: "line-through" },
    caption: { fontFamily: fontFamily.semibold, fontSize: fontSize.caption, color: colors.primary },
    qrBtn: {
      height: 36,
      paddingHorizontal: 12,
      borderRadius: radii.sm,
      backgroundColor: colors.primarySoft,
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
    },
    qrText: { fontFamily: fontFamily.semibold, fontSize: fontSize.secondary, color: colors.primary },
    outlineBtn: {
      height: 36,
      paddingHorizontal: 10,
      borderRadius: radii.sm,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      justifyContent: "center",
    },
    paidText: { fontFamily: fontFamily.semibold, fontSize: fontSize.caption, color: colors.text },
    undoText: { fontFamily: fontFamily.regular, fontSize: fontSize.caption, color: colors.textMuted },
  });
