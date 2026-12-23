import { StyleSheet, Text, View } from "react-native";

import { GradientButton } from "@/components/GradientButton";
import { vi } from "@/i18n/vi";
import { fontFamily, fontSize } from "@/theme";
import type { Theme } from "@/theme/ThemeProvider";
import { useThemedStyles } from "@/theme/useThemedStyles";

/** Voice pane. The real pane arrives with its own ticket; for now the button opens the existing screen. */
export function ModePlaceholder({ onOpen }: { onOpen: () => void }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.wrap} testID="mode-pane-voice">
      <Text style={styles.title}>{vi.entryMenu.voice}</Text>
      <GradientButton testID="mode-open-voice" label={vi.addExpense.openVoice} onPress={onOpen} />
    </View>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    wrap: { padding: 24, gap: 16, alignItems: "stretch" },
    title: { fontFamily: fontFamily.semibold, fontSize: fontSize.title, color: colors.text, textAlign: "center" },
  });
