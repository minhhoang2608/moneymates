import { ActivityIndicator, StyleSheet, Text, View } from "react-native";

import { AnimatedSheet } from "@/components/AnimatedSheet";
import { GradientButton } from "@/components/GradientButton";
import { PressableScale } from "@/components/PressableScale";
import { vi } from "@/i18n/vi";
import { fontFamily, fontSize } from "@/theme";
import { useTheme, type Theme } from "@/theme/ThemeProvider";
import { useThemedStyles } from "@/theme/useThemedStyles";

/** "Khôi phục từ file này?" (design: RestoreConfirm.dc.html). */
export function RestoreConfirmSheet({
  visible,
  date,
  groupCount,
  expenseCount,
  onCancel,
  onConfirm,
  busy = false,
}: {
  visible: boolean;
  date: string;
  groupCount: number;
  expenseCount: number;
  onCancel: () => void;
  onConfirm: () => void;
  busy?: boolean;
}) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  return (
    <AnimatedSheet visible={visible} onClose={onCancel} variant="popup" testID="restore-confirm">
      <View accessibilityRole="alert" accessibilityLabel={vi.backup.confirmTitle} style={styles.card}>
        <Text style={styles.title}>{vi.backup.confirmTitle}</Text>
        <View style={styles.item}>
          <Text style={styles.itemName} testID="restore-confirm-date">
            {vi.backup.confirmDate(date)}
          </Text>
          <Text style={styles.itemCaption} testID="restore-confirm-counts">
            {vi.backup.confirmCounts(groupCount, expenseCount)}
          </Text>
        </View>
        <Text style={styles.message}>{vi.backup.confirmWarning}</Text>
        <View style={styles.row}>
          <PressableScale
            testID="restore-confirm-cancel"
            accessibilityRole="button"
            style={[styles.btn, styles.cancel]}
            disabled={busy}
            onPress={onCancel}
          >
            <Text style={styles.cancelText}>{vi.backup.cancel}</Text>
          </PressableScale>
          <GradientButton
            testID="restore-confirm-confirm"
            label={busy ? vi.backup.busy : vi.backup.confirmRestore}
            disabled={busy}
            onPress={onConfirm}
            style={styles.btn}
            icon={busy ? <ActivityIndicator color={colors.onPrimary} testID="restore-confirm-busy" /> : undefined}
          />
        </View>
      </View>
    </AnimatedSheet>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    card: { backgroundColor: colors.surface, borderRadius: 20, padding: 20, gap: 10 },
    title: { fontFamily: fontFamily.semibold, fontSize: fontSize.title, color: colors.text },
    item: { backgroundColor: colors.background, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 14, gap: 2 },
    itemName: { fontFamily: fontFamily.semibold, fontSize: fontSize.row, color: colors.text },
    itemCaption: { fontFamily: fontFamily.regular, fontSize: fontSize.secondary, color: colors.textMuted },
    message: { fontFamily: fontFamily.regular, fontSize: fontSize.body, lineHeight: 20, color: colors.textMuted },
    row: { flexDirection: "row", gap: 10, marginTop: 6 },
    btn: { flex: 1, height: 52, borderRadius: 14, alignItems: "center", justifyContent: "center" },
    cancel: { borderWidth: 1.5, borderColor: colors.primary, backgroundColor: colors.surface },
    cancelText: { fontFamily: fontFamily.semibold, fontSize: fontSize.row, color: colors.primary },
  });
