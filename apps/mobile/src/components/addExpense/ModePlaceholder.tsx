import { StyleSheet, Text, View } from "react-native";

import { GradientButton } from "@/components/GradientButton";
import { vi } from "@/i18n/vi";
import { fontFamily, fontSize } from "@/theme";
import type { Theme } from "@/theme/ThemeProvider";
import { useThemedStyles } from "@/theme/useThemedStyles";

/** Voice / Chụp bill pane. The real panes arrive with their own tickets; for now the button opens the existing screen. */
export function ModePlaceholder({ kind, onOpen }: { kind: "voice" | "bill"; onOpen: () => void }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.wrap} testID={`mode-pane-${kind}`}>
      <Text style={styles.title}>{kind === "voice" ? vi.entryMenu.voice : vi.entryMenu.bill}</Text>
      <GradientButton
        testID={`mode-open-${kind}`}
        label={kind === "voice" ? vi.addExpense.openVoice : vi.addExpense.openBill}
        onPress={onOpen}
      />
    </View>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    wrap: { padding: 24, gap: 16, alignItems: "stretch" },
    title: { fontFamily: fontFamily.semibold, fontSize: fontSize.title, color: colors.text, textAlign: "center" },
  });
