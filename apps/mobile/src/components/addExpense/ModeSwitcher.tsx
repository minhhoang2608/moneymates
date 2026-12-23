import { StyleSheet, Text, View } from "react-native";

import { CameraIcon, MicIcon } from "@/components/icons";
import { PressableScale } from "@/components/PressableScale";
import { vi } from "@/i18n/vi";
import { fontFamily, fontSize } from "@/theme";
import { brand } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";
import type { AddExpenseMode } from "@/stores/addExpenseDraft";

const TABS: { mode: AddExpenseMode; label: string }[] = [
  { mode: "manual", label: vi.entryMenu.manual },
  { mode: "voice", label: vi.entryMenu.voice },
  { mode: "bill", label: vi.entryMenu.bill },
];

/** Three tabs on the sheet's gradient header: Nhập tay / Voice / Chụp bill. White pill = selected. */
export function ModeSwitcher({ mode, onChange }: { mode: AddExpenseMode; onChange: (m: AddExpenseMode) => void }) {
  const { colors } = useTheme();
  return (
    <View style={styles.row} accessibilityLabel={vi.entryMode.label} testID="entry-mode-switch">
      {TABS.map((t) => {
        const active = t.mode === mode;
        const color = active ? brand.gradient.from : colors.onPrimary;
        return (
          <PressableScale
            key={t.mode}
            testID={`entry-mode-${t.mode}`}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(t.mode)}
            style={[styles.tab, active && { backgroundColor: colors.onPrimary }]}
          >
            {t.mode === "voice" ? <MicIcon color={color} size={16} /> : null}
            {t.mode === "bill" ? <CameraIcon color={color} size={16} /> : null}
            <Text style={[styles.text, { color }]}>{t.label}</Text>
          </PressableScale>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: 6, padding: 4, borderRadius: 14, backgroundColor: "rgba(255,255,255,0.18)" },
  tab: {
    flex: 1,
    height: 36,
    borderRadius: 11,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  text: { fontFamily: fontFamily.semibold, fontSize: fontSize.secondary },
});
