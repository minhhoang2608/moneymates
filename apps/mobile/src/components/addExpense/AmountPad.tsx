import { StyleSheet, Text, View } from "react-native";

import { PressableScale } from "@/components/PressableScale";
import { vi } from "@/i18n/vi";
import { formatVnd, interpretPadInput } from "@/lib/money";
import { fontFamily, fontSize, radii } from "@/theme";
import type { Theme } from "@/theme/ThemeProvider";
import { useThemedStyles } from "@/theme/useThemedStyles";

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "000", "0", "⌫"] as const;

type Props = {
  text: string;
  onChange: (text: string) => void;
  onDone: () => void;
};

/** "Nhập tay – gõ số tiền": the number the user types, 3 quick amounts and a 3×4 pad. */
export function AmountPad({ text, onChange, onDone }: Props) {
  const styles = useThemedStyles(makeStyles);
  const { vnd, suggestions } = interpretPadInput(text);
  const press = (k: (typeof KEYS)[number]) => {
    if (k === "⌫") onChange(text.slice(0, -1));
    else if (text === "" && k === "000") return;
    else onChange(text + k);
  };
  return (
    <View style={styles.wrap} testID="amount-pad">
      <Text style={styles.typed} testID="amount-pad-typed">
        {vi.addExpense.youTyped(text || "0")}
      </Text>
      <Text style={styles.value} testID="amount-pad-value">
        {formatVnd(vnd ?? 0)}
      </Text>
      <View style={styles.pills}>
        {suggestions.map((s, i) => (
          <PressableScale
            key={s}
            testID={`amount-suggestion-${i}`}
            accessibilityRole="button"
            onPress={() => onChange(String(s))}
            style={[styles.pill, vnd === s && styles.pillActive]}
          >
            <Text style={[styles.pillText, vnd === s && styles.pillTextActive]}>{formatVnd(s)}</Text>
          </PressableScale>
        ))}
      </View>
      <View style={styles.grid}>
        {KEYS.map((k) => (
          <PressableScale
            key={k}
            testID={k === "⌫" ? "pad-key-backspace" : `pad-key-${k}`}
            accessibilityRole="button"
            accessibilityLabel={k === "⌫" ? vi.addExpense.backspace : k}
            onPress={() => press(k)}
            style={styles.key}
          >
            <Text style={styles.keyText}>{k}</Text>
          </PressableScale>
        ))}
      </View>
      <PressableScale testID="amount-continue" accessibilityRole="button" onPress={onDone} style={styles.done}>
        <Text style={styles.doneText}>{vi.addExpense.continue}</Text>
      </PressableScale>
    </View>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    wrap: { padding: 16, gap: 10, backgroundColor: colors.surface },
    typed: {
      fontFamily: fontFamily.regular,
      fontSize: fontSize.secondary,
      color: colors.textMuted,
      textAlign: "center",
    },
    value: { fontFamily: fontFamily.bold, fontSize: 34, color: colors.text, textAlign: "center" },
    pills: { flexDirection: "row", justifyContent: "center", gap: 8, minHeight: 36 },
    pill: {
      paddingHorizontal: 12,
      height: 36,
      borderRadius: 18,
      backgroundColor: colors.primarySoft,
      justifyContent: "center",
    },
    pillActive: { backgroundColor: colors.primary },
    pillText: { fontFamily: fontFamily.semibold, fontSize: fontSize.secondary, color: colors.primary },
    pillTextActive: { color: colors.onPrimary },
    grid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    key: {
      width: "31.8%",
      height: 52,
      borderRadius: radii.sm,
      backgroundColor: colors.background,
      alignItems: "center",
      justifyContent: "center",
    },
    keyText: { fontFamily: fontFamily.semibold, fontSize: 22, color: colors.text },
    done: {
      height: 52,
      borderRadius: radii.button,
      backgroundColor: colors.primary,
      alignItems: "center",
      justifyContent: "center",
    },
    doneText: { fontFamily: fontFamily.semibold, fontSize: 16, color: colors.onPrimary },
  });
