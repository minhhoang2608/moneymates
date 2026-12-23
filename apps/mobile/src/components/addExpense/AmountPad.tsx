import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { GradientButton } from "@/components/GradientButton";
import { BackspaceIcon } from "@/components/icons";
import { PressableScale } from "@/components/PressableScale";
import { vi } from "@/i18n/vi";
import { formatVnd, interpretPadInput } from "@/lib/money";
import { fontFamily, fontSize } from "@/theme";
import { useTheme, type Theme } from "@/theme/ThemeProvider";
import { useThemedStyles } from "@/theme/useThemedStyles";

import { amountPadLayout, PILL_HEIGHT, TYPED_LINE } from "./amountPadLayout";

const ROWS = [
  ["1", "2", "3"],
  ["4", "5", "6"],
  ["7", "8", "9"],
  ["000", "0", "⌫"],
] as const;

type Props = {
  text: string;
  onChange: (text: string) => void;
  onDone: () => void;
  /** Height of the sheet below its header. The pad takes all of it. */
  available: number;
};

/** "Nhập tay – gõ số tiền": the number the user types, 3 quick amounts and a 3×4 pad. */
export function AmountPad({ text, onChange, onDone, available }: Props) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const layout = amountPadLayout(available, useSafeAreaInsets().bottom);
  const { vnd, suggestions } = interpretPadInput(text);
  const press = (k: (typeof ROWS)[number][number]) => {
    if (k === "⌫") onChange(text.slice(0, -1));
    else if (text === "" && k === "000") return;
    else onChange(text + k);
  };
  return (
    <View testID="amount-pad" style={[styles.root, { height: available }]}>
      {/* With large system text this part scrolls, so the keys and "Tiếp tục" are never cut off. */}
      <ScrollView
        style={styles.top}
        contentContainerStyle={[styles.topContent, { paddingVertical: layout.topPadding, gap: layout.topGap }]}
        keyboardShouldPersistTaps="handled"
        alwaysBounceVertical={false}
      >
        {layout.showTyped ? (
          <Text style={styles.typed} testID="amount-pad-typed">
            {vi.addExpense.youTyped(text || "0")}
          </Text>
        ) : null}
        <Text
          style={[styles.value, { fontSize: layout.valueFont, lineHeight: layout.valueLine }]}
          testID="amount-pad-value"
          numberOfLines={1}
          adjustsFontSizeToFit
        >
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
      </ScrollView>
      <View
        testID="amount-pad-keys"
        style={[styles.pad, { paddingTop: layout.padTop, paddingBottom: layout.paddingBottom, gap: layout.keyGap }]}
      >
        {ROWS.map((row) => (
          <View key={row[0]} testID={`pad-row-${row[0]}`} style={styles.row}>
            {row.map((k) => (
              <PressableScale
                key={k}
                testID={k === "⌫" ? "pad-key-backspace" : `pad-key-${k}`}
                accessibilityRole="button"
                accessibilityLabel={k === "⌫" ? vi.addExpense.backspace : k}
                onPress={() => press(k)}
                style={[styles.key, { height: layout.key }]}
              >
                {k === "⌫" ? <BackspaceIcon color={colors.text} size={24} /> : <Text style={styles.keyText}>{k}</Text>}
              </PressableScale>
            ))}
          </View>
        ))}
        <GradientButton
          testID="amount-continue"
          label={vi.addExpense.continue}
          onPress={onDone}
          style={{ height: layout.button }}
        />
      </View>
    </View>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    // The amount stays under the header and the keys at the bottom, also on a tall phone.
    root: { justifyContent: "space-between", backgroundColor: colors.background },
    top: { flexGrow: 0, flexShrink: 1, backgroundColor: colors.background },
    topContent: { paddingHorizontal: 20 },
    pad: { flexShrink: 0, paddingHorizontal: 12, backgroundColor: colors.segmentBg },
    typed: {
      fontFamily: fontFamily.regular,
      fontSize: fontSize.secondary,
      lineHeight: TYPED_LINE,
      color: colors.textMuted,
      textAlign: "center",
    },
    value: { fontFamily: fontFamily.bold, letterSpacing: -1, color: colors.text, textAlign: "center" },
    pills: { flexDirection: "row", gap: 8, minHeight: PILL_HEIGHT },
    pill: {
      flex: 1,
      height: PILL_HEIGHT,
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
    row: { flexDirection: "row", gap: 8 },
    key: {
      flex: 1,
      borderRadius: 12,
      backgroundColor: colors.surface,
      alignItems: "center",
      justifyContent: "center",
    },
    keyText: { fontFamily: fontFamily.semibold, fontSize: 22, color: colors.text },
  });
