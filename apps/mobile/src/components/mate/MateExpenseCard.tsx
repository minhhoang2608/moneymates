import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { CheckIcon } from "@/components/icons";
import { PressableScale } from "@/components/PressableScale";
import { useRepositories } from "@/db/RepositoriesProvider";
import { vi } from "@/i18n/vi";
import { loadMateCard, toLocalDate, type MateCard } from "@/lib/mate";
import { formatVnd } from "@/lib/money";
import { shiftLocalDate } from "@/lib/stats/dayPopup";
import { useExpenseChanges } from "@/stores/expenseChanges";
import { fontFamily, fontSize } from "@/theme";
import type { Theme } from "@/theme/ThemeProvider";
import { useTheme } from "@/theme/ThemeProvider";
import { useThemedStyles } from "@/theme/useThemedStyles";

/** Null for today; the card names the day only when it is another one. */
export function cardDay(date: string, now: Date): string | null {
  const today = toLocalDate(now);
  if (date === today) return null;
  if (date === shiftLocalDate(today, -1)) return vi.mate.yesterday;
  const [y, m, d] = date.split("-");
  return y === today.slice(0, 4) ? `${d}/${m}` : `${d}/${m}/${y}`;
}

/** The expense Mate just saved. It follows later edits, a delete and "Hoàn tác". */
export function MateExpenseCard({ card, onFix }: { card: MateCard; onFix: (txnId: string) => void }) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const repos = useRepositories();
  const version = useExpenseChanges((s) => s.version);
  const [shown, setShown] = useState<MateCard | null>(card);

  useEffect(() => {
    let alive = true;
    loadMateCard(repos, card.txnId)
      .catch(() => null) // the group is gone, and its expenses with it
      .then((c) => alive && setShown(c));
    return () => {
      alive = false;
    };
  }, [repos, card.txnId, version]);

  if (!shown) {
    return (
      <View style={styles.card} testID="mate-card-deleted">
        <Text style={styles.meta}>{vi.mate.deleted}</Text>
      </View>
    );
  }
  const split = shown.splitMode === "equal" ? vi.mate.splitEqual : vi.mate.splitOther;
  const meta = [
    vi.mate.paidBy(shown.payerName),
    split(shown.shareCount),
    shown.categoryName,
    cardDay(shown.date, new Date()),
  ];
  return (
    <View style={styles.card} testID="mate-card">
      <View style={styles.added}>
        <CheckIcon color={colors.primary} size={14} />
        <Text style={styles.addedText}>{vi.mate.added(shown.groupName)}</Text>
      </View>
      <View style={styles.row}>
        <Text style={styles.name} testID="mate-card-name">
          {shown.name.charAt(0).toUpperCase() + shown.name.slice(1)}
        </Text>
        <Text style={styles.amount} testID="mate-card-amount">
          {formatVnd(shown.amount)}
        </Text>
      </View>
      <Text style={styles.meta} testID="mate-card-meta">
        {meta.filter(Boolean).join(" · ")}
      </Text>
      <PressableScale
        testID="mate-card-fix"
        accessibilityRole="button"
        onPress={() => onFix(shown.txnId)}
        style={styles.fix}
      >
        <Text style={styles.fixText}>{vi.mate.fix}</Text>
      </PressableScale>
    </View>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    card: {
      alignSelf: "stretch",
      backgroundColor: colors.surface,
      borderRadius: 18,
      borderBottomLeftRadius: 4,
      paddingHorizontal: 14,
      paddingVertical: 12,
      gap: 8,
    },
    added: {
      alignSelf: "flex-start",
      flexDirection: "row",
      alignItems: "center",
      gap: 5,
      backgroundColor: colors.primarySoft,
      borderRadius: 8,
      paddingHorizontal: 8,
      paddingVertical: 4,
    },
    addedText: { flexShrink: 1, fontFamily: fontFamily.semibold, fontSize: fontSize.caption, color: colors.primary },
    row: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", gap: 8 },
    name: { flexShrink: 1, fontFamily: fontFamily.semibold, fontSize: 15, color: colors.text },
    amount: { fontFamily: fontFamily.bold, fontSize: 18, color: colors.text },
    meta: { fontFamily: fontFamily.regular, fontSize: fontSize.caption, lineHeight: 17, color: colors.textMuted },
    fix: {
      minHeight: 44,
      borderRadius: 12,
      borderWidth: 1.5,
      borderColor: colors.primary,
      alignItems: "center",
      justifyContent: "center",
    },
    fixText: { fontFamily: fontFamily.semibold, fontSize: 14, color: colors.primary },
  });
