import { StyleSheet, Text, View } from "react-native";

import { PressableScale } from "@/components/PressableScale";
import { vi } from "@/i18n/vi";
import type { Currency } from "@/lib/currency";
import type { Unconverted } from "@/lib/stats/fxTotals";
import { summarizeUnconverted } from "@/lib/stats/unconvertedSummary";
import { fontFamily, fontSize } from "@/theme";
import type { Theme } from "@/theme/ThemeProvider";
import { useThemedStyles } from "@/theme/useThemedStyles";

type Props = {
  items: readonly Unconverted[];
  /** Group id → name. */
  groups: ReadonlyMap<string, string>;
  own?: readonly Currency[];
  onPress: (groupId: string) => void;
  testID?: string;
};

/** "Chưa quy đổi" row: amounts of groups without an exchange rate, with a shortcut to add the rate. */
export function UnconvertedRow({ items, groups, own, onPress, testID = "unconverted-row" }: Props) {
  const styles = useThemedStyles(makeStyles);
  const summary = summarizeUnconverted(items, groups, own);
  if (!summary) return null;
  const title = vi.fx.unconverted(summary.text);
  const caption = `${summary.groupNames.join(", ")} · ${vi.fx.notAdded}`;
  return (
    <PressableScale
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${caption}`}
      onPress={() => onPress(summary.targetGroupId)}
      style={styles.row}
    >
      <View style={styles.texts}>
        <Text testID={`${testID}-amount`} style={styles.title}>
          {title}
        </Text>
        <Text style={styles.caption}>{caption}</Text>
      </View>
      <Text testID={`${testID}-action`} style={styles.action}>
        {vi.fx.addRate}
      </Text>
    </PressableScale>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      minHeight: 52,
      paddingVertical: 8,
      paddingHorizontal: 14,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    texts: { flex: 1, gap: 2 },
    title: { fontFamily: fontFamily.semibold, fontSize: 14, color: colors.text },
    caption: { fontFamily: fontFamily.regular, fontSize: fontSize.caption, color: colors.textMuted },
    action: { fontFamily: fontFamily.semibold, fontSize: 13, color: colors.primary },
  });
