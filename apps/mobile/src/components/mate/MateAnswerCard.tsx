import { StyleSheet, Text, View } from "react-native";

import { PressableScale } from "@/components/PressableScale";
import type { MateAnswer } from "@/lib/mate";
import { VND } from "@/lib/currency";
import { formatMoney } from "@/lib/money";
import { fontFamily } from "@/theme";
import type { Theme } from "@/theme/ThemeProvider";
import { useThemedStyles } from "@/theme/useThemedStyles";

/** The answer to a spending question (ChatQuery): a heading, the total, one line per row and the way to Tổng kết. */
export function MateAnswerCard({
  answer: { title, total, rows, summary, currency = VND },
  onOpenSummary,
}: {
  answer: MateAnswer;
  onOpenSummary: (groupId: string) => void;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.card} testID="mate-answer">
      <View style={styles.head}>
        <Text style={styles.title} testID="mate-answer-title">
          {title}
        </Text>
        {total === null ? null : (
          <Text style={styles.total} testID="mate-answer-total">
            {formatMoney(total, currency)}
          </Text>
        )}
      </View>
      {rows.map((r, i) => (
        <View key={i} style={styles.row} testID={`mate-answer-row-${i}`}>
          <Text style={styles.label}>{r.label}</Text>
          <Text style={styles.amount}>{formatMoney(r.amount, currency)}</Text>
        </View>
      ))}
      {summary ? (
        <PressableScale
          testID="mate-answer-summary"
          accessibilityRole="button"
          onPress={() => onOpenSummary(summary.groupId)}
          style={styles.link}
        >
          <Text style={styles.linkText}>{summary.label}</Text>
        </PressableScale>
      ) : null}
    </View>
  );
}

const makeStyles = ({ colors, pastels }: Theme) =>
  StyleSheet.create({
    card: {
      alignSelf: "stretch",
      backgroundColor: colors.surface,
      borderRadius: 18,
      borderBottomLeftRadius: 4,
      padding: 14,
      gap: 10,
    },
    head: { gap: 2 },
    title: { fontFamily: fontFamily.regular, fontSize: 13, color: colors.textMuted },
    total: { fontFamily: fontFamily.bold, fontSize: 22, color: colors.text },
    row: {
      flexDirection: "row",
      justifyContent: "space-between",
      gap: 8,
      borderTopWidth: 1,
      borderTopColor: colors.divider,
      paddingTop: 10,
    },
    label: { flexShrink: 1, fontFamily: fontFamily.regular, fontSize: 14, color: colors.text },
    amount: { fontFamily: fontFamily.semibold, fontSize: 14, color: colors.text },
    link: {
      minHeight: 44,
      borderRadius: 12,
      backgroundColor: pastels.violet.bg,
      alignItems: "center",
      justifyContent: "center",
    },
    linkText: { fontFamily: fontFamily.semibold, fontSize: 14, color: colors.primary },
  });
