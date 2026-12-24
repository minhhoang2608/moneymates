import { useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { AnimatedSheet } from "@/components/AnimatedSheet";
import { GradientButton } from "@/components/GradientButton";
import { PressableScale } from "@/components/PressableScale";
import { vi } from "@/i18n/vi";
import { fontFamily, fontSize } from "@/theme";
import type { Theme } from "@/theme/ThemeProvider";
import { useThemedStyles } from "@/theme/useThemedStyles";

const WARNING_RE = /^(.*?Sau khi (?:xoá|sửa), )(.+?)(\.?)$/s;

/** Splits "… Sau khi xoá, <consequence>." so the consequence can be bold (null when there is none). */
export function splitWarning(text: string): { lead: string; strong: string; tail: string } | null {
  const m = WARNING_RE.exec(text);
  return m ? { lead: m[1], strong: m[2], tail: m[3] } : null;
}

/** Shared "are you sure?" popup (design: DeleteConfirm.dc.html, DeletePaid.dc.html). */
export function ConfirmPopup({
  visible,
  title,
  itemName,
  itemCaption,
  amount,
  warning,
  message,
  confirmLabel = vi.confirmPopup.confirm,
  cancelLabel = vi.confirmPopup.cancel,
  tone = "danger",
  onConfirm,
  onCancel,
  onHidden,
  testID = "confirm-popup",
}: {
  visible: boolean;
  title: string;
  itemName?: string;
  itemCaption?: string;
  /** Formatted amount shown bold on the right of the item box. */
  amount?: string;
  /** Consequence note (warning colours), e.g. a settled payment that flips direction. */
  warning?: string[];
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** "danger" (red) for deletes, "primary" (gradient) for a confirmation that removes nothing. */
  tone?: "danger" | "primary";
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
  /** Called once the popup has fully disappeared (after its exit animation). */
  onHidden?: () => void;
  testID?: string;
}) {
  const styles = useThemedStyles(makeStyles);
  const [busy, setBusy] = useState(false);
  const running = useRef(false);

  const confirm = async () => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    try {
      await onConfirm();
    } finally {
      running.current = false;
      setBusy(false);
    }
  };

  return (
    <AnimatedSheet visible={visible} onClose={onCancel} variant="popup" testID={testID} onHidden={onHidden}>
      <View accessibilityRole="alert" accessibilityLabel={title} style={styles.card}>
        <Text style={styles.title}>{title}</Text>
        {itemName ? (
          <View style={styles.item}>
            <View style={styles.itemText}>
              <Text style={styles.itemName} numberOfLines={2}>
                {itemName}
              </Text>
              {itemCaption ? <Text style={styles.itemCaption}>{itemCaption}</Text> : null}
            </View>
            {amount ? (
              <Text style={styles.itemAmount} testID={`${testID}-amount`}>
                {amount}
              </Text>
            ) : null}
          </View>
        ) : null}
        {warning?.map((w) => (
          <View key={w} accessibilityRole="text" style={styles.warning} testID={`${testID}-warning`}>
            <WarningText text={w} testID={testID} />
          </View>
        ))}
        {message ? <Text style={styles.message}>{message}</Text> : null}
        <View style={styles.row}>
          <PressableScale
            testID={`${testID}-cancel`}
            accessibilityRole="button"
            style={[styles.btn, styles.cancel]}
            onPress={onCancel}
          >
            <Text style={styles.cancelText}>{cancelLabel}</Text>
          </PressableScale>
          {tone === "primary" ? (
            <GradientButton
              testID={`${testID}-confirm`}
              label={confirmLabel}
              disabled={busy}
              style={styles.btn}
              onPress={confirm}
            />
          ) : (
            <PressableScale
              testID={`${testID}-confirm`}
              accessibilityRole="button"
              accessibilityState={{ disabled: busy }}
              disabled={busy}
              style={[styles.btn, styles.confirm]}
              onPress={confirm}
            >
              <Text style={styles.confirmText}>{confirmLabel}</Text>
            </PressableScale>
          )}
        </View>
      </View>
    </AnimatedSheet>
  );
}

function WarningText({ text, testID }: { text: string; testID: string }) {
  const styles = useThemedStyles(makeStyles);
  const parts = splitWarning(text);
  if (!parts) return <Text style={styles.warningText}>{text}</Text>;
  return (
    <Text style={styles.warningText}>
      {parts.lead}
      <Text style={styles.warningStrong} testID={`${testID}-warning-strong`}>
        {parts.strong}
      </Text>
      {parts.tail}
    </Text>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    card: { backgroundColor: colors.surface, borderRadius: 20, padding: 20, gap: 8 },
    title: { fontFamily: fontFamily.semibold, fontSize: 17, color: colors.text },
    item: {
      backgroundColor: colors.background,
      borderRadius: 12,
      paddingVertical: 12,
      paddingHorizontal: 14,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
    },
    itemText: { flex: 1, gap: 2 },
    itemAmount: { fontFamily: fontFamily.bold, fontSize: 16, color: colors.text },
    warning: { backgroundColor: colors.warningBg, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 14 },
    warningStrong: { fontFamily: fontFamily.semibold },
    warningText: { fontFamily: fontFamily.regular, fontSize: 14, lineHeight: 20, color: colors.warningText },
    itemName: { fontFamily: fontFamily.semibold, fontSize: 15, color: colors.text },
    itemCaption: { fontFamily: fontFamily.regular, fontSize: fontSize.caption, color: colors.textMuted },
    message: { fontFamily: fontFamily.regular, fontSize: 14, lineHeight: 20, color: colors.textMuted },
    row: { flexDirection: "row", gap: 10, marginTop: 10 },
    btn: { flex: 1, height: 48, borderRadius: 14, alignItems: "center", justifyContent: "center" },
    cancel: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
    cancelText: { fontFamily: fontFamily.semibold, fontSize: 15, color: colors.text },
    confirm: { backgroundColor: colors.dangerFill },
    confirmText: { fontFamily: fontFamily.semibold, fontSize: 15, color: colors.onPrimary },
  });
