import { useState } from "react";
import { Image, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AnimatedSheet } from "@/components/AnimatedSheet";
import { CloseIcon } from "@/components/icons";
import { PressableScale } from "@/components/PressableScale";
import { vi } from "@/i18n/vi";
import { thumbUriOf } from "@/lib/bill/thumbnail";
import { fontFamily, fontSize } from "@/theme";
import type { Theme } from "@/theme/ThemeProvider";
import { camera } from "@/theme/tokens";
import { useThemedStyles } from "@/theme/useThemedStyles";

const t = vi.addExpense.bill;

/** The attached bill on top of the form: read or not, tap to see the photo, "Chụp lại". */
export function BillPhotoCard({
  uri,
  notice,
  question = null,
  onRetake,
  onReread,
}: {
  uri: string;
  notice: string | null;
  /** The bill is in another currency than the group's: asked instead of a read amount. */
  question?: string | null;
  onRetake: () => void;
  onReread: () => void;
}) {
  const styles = useThemedStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  // Photos saved before thumbnails existed have none: show the photo itself.
  const [noThumbFor, setNoThumbFor] = useState<string | null>(null);
  const thumb = noThumbFor === uri ? uri : thumbUriOf(uri);
  return (
    <View style={[styles.card, (!!notice || !!question) && styles.cardWarning]} testID="bill-photo-card">
      <PressableScale
        testID="bill-photo-open"
        accessibilityRole="button"
        accessibilityLabel={`${(notice ?? t.done).replace(/\.+\s*$/, "")}. ${t.viewPhoto}`}
        onPress={() => setOpen(true)}
        style={styles.main}
      >
        <Image testID="bill-photo" source={{ uri: thumb }} onError={() => setNoThumbFor(uri)} style={styles.thumb} />
        <View style={styles.texts}>
          <Text style={[styles.title, !!notice && styles.warningText]}>{notice ? t.failed : t.done}</Text>
          {notice ? (
            <Text testID="bill-notice" accessibilityRole="alert" style={[styles.caption, styles.warningText]}>
              {notice}
            </Text>
          ) : question ? (
            <Text
              testID="bill-currency-question"
              accessibilityRole="alert"
              style={[styles.caption, styles.warningText]}
            >
              {question}
            </Text>
          ) : (
            <Text style={styles.caption}>{t.viewPhoto}</Text>
          )}
        </View>
      </PressableScale>
      {notice ? (
        <PressableScale testID="bill-reread" accessibilityRole="button" onPress={onReread} style={styles.retake}>
          <Text style={[styles.retakeText, styles.warningText]}>{vi.bill.reread}</Text>
        </PressableScale>
      ) : null}
      <PressableScale testID="bill-retake" accessibilityRole="button" onPress={onRetake} style={styles.retake}>
        <Text style={[styles.retakeText, !!notice && styles.warningText]}>{vi.bill.retake}</Text>
      </PressableScale>

      <AnimatedSheet visible={open} onClose={() => setOpen(false)} variant="fullscreen" testID="bill-photo-viewer">
        <View style={styles.viewer}>
          <Image source={{ uri }} style={styles.full} resizeMode="contain" accessibilityLabel={t.photo} />
          <PressableScale
            testID="bill-photo-close"
            accessibilityRole="button"
            accessibilityLabel={t.closePhoto}
            onPress={() => setOpen(false)}
            style={[styles.close, { top: insets.top + 12 }]}
          >
            <CloseIcon color={camera.text} size={20} />
          </PressableScale>
        </View>
      </AnimatedSheet>
    </View>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    card: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingVertical: 8,
      paddingHorizontal: 12,
      borderRadius: 14,
      backgroundColor: colors.primarySoft,
    },
    cardWarning: { backgroundColor: colors.warningBg },
    warningText: { color: colors.warningText },
    main: { flex: 1, flexDirection: "row", alignItems: "center", gap: 12 },
    thumb: {
      width: 34,
      height: 42,
      borderRadius: 5,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: camera.receipt,
    },
    texts: { flex: 1, gap: 1 },
    title: { fontFamily: fontFamily.semibold, fontSize: fontSize.body, color: colors.primary },
    caption: { fontFamily: fontFamily.regular, fontSize: fontSize.caption, color: colors.textMuted },
    retake: { minHeight: 44, justifyContent: "center" },
    retakeText: { fontFamily: fontFamily.semibold, fontSize: fontSize.secondary, color: colors.primary },
    viewer: { flex: 1, backgroundColor: camera.bg },
    full: { flex: 1 },
    close: {
      position: "absolute",
      right: 16,
      width: 44,
      height: 44,
      borderRadius: 22,
      backgroundColor: camera.round,
      alignItems: "center",
      justifyContent: "center",
    },
  });
