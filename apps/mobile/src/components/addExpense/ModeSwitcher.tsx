import { StyleSheet, Text, View } from "react-native";

import { CameraIcon, MicIcon, PencilIcon } from "@/components/icons";
import { PressableScale } from "@/components/PressableScale";
import { vi } from "@/i18n/vi";
import { fontFamily, fontSize } from "@/theme";
import { headerTab } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";
import type { AddExpenseMode } from "@/stores/addExpenseDraft";

const TABS: { mode: AddExpenseMode; label: string; Icon: typeof MicIcon }[] = [
  { mode: "manual", label: vi.entryMenu.manual, Icon: PencilIcon },
  { mode: "voice", label: vi.entryMenu.voice, Icon: MicIcon },
  { mode: "bill", label: vi.entryMenu.bill, Icon: CameraIcon },
];

/** Three tabs on the sheet's gradient header: Nhập tay / Voice / Chụp bill. The selected one looks like a card. */
export function ModeSwitcher({ mode, onChange }: { mode: AddExpenseMode; onChange: (m: AddExpenseMode) => void }) {
  const { colors } = useTheme();
  return (
    <View style={styles.row} accessibilityLabel={vi.entryMode.label} testID="entry-mode-switch">
      {TABS.map((t) => {
        const active = t.mode === mode;
        const color = active ? colors.primary : colors.onPrimary;
        return (
          <PressableScale
            key={t.mode}
            testID={`entry-mode-${t.mode}`}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(t.mode)}
            style={[styles.tab, active && { backgroundColor: colors.surface }]}
          >
            <t.Icon color={color} size={17} />
            <Text style={[styles.text, { color }]}>{t.label}</Text>
          </PressableScale>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: 6 },
  tab: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    backgroundColor: headerTab,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  text: { fontFamily: fontFamily.semibold, fontSize: fontSize.secondary },
});
