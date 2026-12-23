import { StyleSheet, Text, View } from "react-native";
import { PressableScale } from "@/components/PressableScale";

import { vi } from "@/i18n/vi";
import { fontFamily, fontSize } from "@/theme";
import type { Theme } from "@/theme/ThemeProvider";
import { useThemedStyles } from "@/theme/useThemedStyles";

export type Chip = { key: string; label: string; active: boolean; onPress: () => void };

export function FilterChips({ chips, showClear, onClear }: { chips: Chip[]; showClear: boolean; onClear: () => void }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.row} testID="history-chips">
      {chips.map((c) => (
        <PressableScale
          key={c.key}
          testID={`history-chip-${c.key}`}
          accessibilityRole="button"
          onPress={c.onPress}
          style={[styles.chip, c.active && styles.chipActive]}
        >
          <Text style={[styles.chipText, c.active && styles.chipTextActive]}>{c.label}</Text>
        </PressableScale>
      ))}
      {showClear ? (
        <PressableScale
          testID="history-clear-filters"
          accessibilityRole="button"
          onPress={onClear}
          style={styles.clear}
        >
          <Text style={styles.clearText}>{vi.history.clearFilters}</Text>
        </PressableScale>
      ) : null}
    </View>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    row: { flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center", marginTop: 12 },
    chip: {
      minHeight: 44,
      paddingHorizontal: 14,
      borderRadius: 22,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      justifyContent: "center",
    },
    chipActive: { borderWidth: 1.5, borderColor: colors.primary, backgroundColor: colors.primarySoft },
    chipText: { fontFamily: fontFamily.medium, fontSize: 13, color: colors.text },
    chipTextActive: { fontFamily: fontFamily.semibold, color: colors.primary },
    clear: { paddingHorizontal: 8, minHeight: 44, justifyContent: "center" },
    clearText: { fontFamily: fontFamily.semibold, fontSize: fontSize.secondary, color: colors.primary },
  });
