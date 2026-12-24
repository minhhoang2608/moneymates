import { ActivityIndicator, StyleSheet, Text, View } from "react-native";

import { AnimatedSheet } from "@/components/AnimatedSheet";
import { GradientButton } from "@/components/GradientButton";
import { PressableScale } from "@/components/PressableScale";
import { vi } from "@/i18n/vi";
import { fontFamily, fontSize } from "@/theme";
import { useTheme, type Theme } from "@/theme/ThemeProvider";
import { useThemedStyles } from "@/theme/useThemedStyles";

/** "File sao lưu đã sẵn sàng" (Android): save to the phone, share, or close. Same style as RestoreConfirmSheet. */
export function BackupReadySheet({
  visible,
  fileName,
  error,
  saved = false,
  busy = false,
  onSave,
  onShare,
  onClose,
}: {
  visible: boolean;
  fileName: string;
  error: string | null;
  saved?: boolean;
  busy?: boolean;
  onSave: () => void;
  onShare: () => void;
  onClose: () => void;
}) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  return (
    <AnimatedSheet visible={visible} onClose={onClose} variant="popup" testID="backup-ready">
      <View accessibilityRole="alert" accessibilityLabel={vi.backup.readyTitle} style={styles.card}>
        <Text style={styles.title}>{vi.backup.readyTitle}</Text>
        <View style={styles.item}>
          <Text style={styles.itemName} selectable testID="backup-ready-name">
            {fileName}
          </Text>
        </View>
        {error ? (
          <Text style={styles.error} testID="backup-ready-error">
            {error}
          </Text>
        ) : saved ? (
          <Text style={styles.saved} testID="backup-ready-saved" accessibilityLiveRegion="polite">
            {vi.backup.saved}
          </Text>
        ) : null}
        <GradientButton
          testID="backup-ready-save"
          label={busy ? vi.backup.busy : vi.backup.saveToDevice}
          disabled={busy}
          onPress={onSave}
          style={styles.btn}
          icon={busy ? <ActivityIndicator color={colors.onPrimary} testID="backup-ready-busy" /> : undefined}
        />
        <PressableScale
          testID="backup-ready-share"
          accessibilityRole="button"
          style={[styles.btn, styles.outline]}
          disabled={busy}
          onPress={onShare}
        >
          <Text style={styles.outlineText}>{vi.backup.share}</Text>
        </PressableScale>
        <PressableScale
          testID="backup-ready-close"
          accessibilityRole="button"
          style={styles.btn}
          disabled={busy}
          onPress={onClose}
        >
          <Text style={styles.closeText}>{vi.backup.close}</Text>
        </PressableScale>
      </View>
    </AnimatedSheet>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    card: { backgroundColor: colors.surface, borderRadius: 20, padding: 20, gap: 10 },
    title: { fontFamily: fontFamily.semibold, fontSize: fontSize.title, color: colors.text },
    item: { backgroundColor: colors.background, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 14 },
    itemName: { fontFamily: fontFamily.semibold, fontSize: fontSize.row, color: colors.text, flexShrink: 1 },
    error: { fontFamily: fontFamily.semibold, fontSize: fontSize.secondary, color: colors.danger },
    saved: { fontFamily: fontFamily.semibold, fontSize: fontSize.secondary, color: colors.primary },
    btn: { width: "100%", height: 52, borderRadius: 14, alignItems: "center", justifyContent: "center" },
    outline: { borderWidth: 1.5, borderColor: colors.primary, backgroundColor: colors.surface },
    outlineText: { fontFamily: fontFamily.semibold, fontSize: fontSize.row, color: colors.primary },
    closeText: { fontFamily: fontFamily.semibold, fontSize: fontSize.row, color: colors.textMuted },
  });
