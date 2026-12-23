import { StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { GradientButton } from "@/components/GradientButton";
import { BackspaceIcon } from "@/components/icons";
import { PressableScale } from "@/components/PressableScale";
import { vi } from "@/i18n/vi";
import { formatVnd, interpretPadInput } from "@/lib/money";
import { fontFamily, fontSize } from "@/theme";
import { useTheme, type Theme } from "@/theme/ThemeProvider";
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
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { vnd, suggestions } = interpretPadInput(text);
  const press = (k: (typeof KEYS)[number]) => {
    if (k === "⌫") onChange(text.slice(0, -1));
    else if (text === "" && k === "000") return;
    else onChange(text + k);
  };
  return (
    <View testID="amount-pad">
      <View style={styles.top}>
        <Text style={styles.typed} testID="amount-pad-typed">
          {vi.addExpense.youTyped(text || "0")}
        </Text>
        <Text style={styles.value} testID="amount-pad-value" numberOfLines={1} adjustsFontSizeToFit>
          {formatVnd(vnd ?? 0)}
        </Text>
        <View style={styles.pills}>
          {suggestions.map((s, i) => (
            <PressableScale
              key={s}
              testID={`amount-suggestion-${i}`}
              accessibilityRole="button"
              accessibilityState={{ selected: vnd === s }}
              onPress={() => onChange(String(s))}
              style={[styles.pill, vnd === s && styles.pillActive]}
            >
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                style={[styles.pillText, vnd === s && styles.pillTextActive]}
              >
                {formatVnd(s)}
              </Text>
            </PressableScale>
          ))}
        </View>
      </View>
      <View testID="amount-pad-keys" style={[styles.pad, { paddingBottom: Math.max(insets.bottom, 12) }]}>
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
              {k === "⌫" ? <BackspaceIcon color={colors.text} size={24} /> : <Text style={styles.keyText}>{k}</Text>}
            </PressableScale>
          ))}
        </View>
        <GradientButton testID="amount-continue" label={vi.addExpense.continue} onPress={onDone} />
      </View>
    </View>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    top: { paddingTop: 16, paddingHorizontal: 20, paddingBottom: 14, gap: 14, backgroundColor: colors.background },
    pad: { paddingTop: 10, paddingHorizontal: 12, gap: 8, backgroundColor: colors.segmentBg },
    typed: {
      fontFamily: fontFamily.regular,
      fontSize: fontSize.secondary,
      color: colors.textMuted,
      textAlign: "center",
    },
    value: { fontFamily: fontFamily.bold, fontSize: 44, letterSpacing: -1, color: colors.text, textAlign: "center" },
    pills: { flexDirection: "row", gap: 8, minHeight: 44 },
    pill: {
      flex: 1,
      height: 44,
      paddingHorizontal: 4,
      borderRadius: 22,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      alignItems: "center",
      justifyContent: "center",
    },
    pillActive: { borderWidth: 1.5, borderColor: colors.primary, backgroundColor: colors.primarySoft },
    pillText: { fontFamily: fontFamily.semibold, fontSize: fontSize.secondary, color: colors.text },
    pillTextActive: { color: colors.primary },
    grid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    key: {
      width: "31.8%",
      height: 52,
      borderRadius: 12,
      backgroundColor: colors.surface,
      alignItems: "center",
      justifyContent: "center",
    },
    keyText: { fontFamily: fontFamily.semibold, fontSize: 22, color: colors.text },
  });
