import { StyleSheet, Text, View } from "react-native";

import { GradientFill } from "@/components/GradientButton";
import { vi } from "@/i18n/vi";
import { formatGroupDates } from "@/lib/group/format";
import { formatRecapDay } from "@/lib/group/recapFormat";
import { categoryChartColors } from "@/lib/stats/categoryColors";
import type { RecapExpenseHighlight, TripRecap } from "@/lib/group/tripRecap";
import { formatMoney } from "@/lib/money";
import { fontFamily, fontSize, radii } from "@/theme";
import type { Theme } from "@/theme/ThemeProvider";
import { useTheme } from "@/theme/ThemeProvider";
import type { PastelName } from "@/theme/tokens";
import { useThemedStyles } from "@/theme/useThemedStyles";

const t = vi.tripRecap;

type Tile = { key: string; tone: PastelName; label: string; value: string; amount: number };

/** The shareable recap image. It gets only `TripRecap`, which has no account number and no debt. */
export function TripRecapImage({ recap }: { recap: TripRecap }) {
  const styles = useThemedStyles(makeStyles);
  const { colors, pastels } = useTheme();

  const nameOf = (e: RecapExpenseHighlight) =>
    e.name.trim() || recap.categories.find((c) => c.categoryId === e.categoryId)?.name || "";
  const { topPayer, biggestDay, largestExpense, mostExpensiveMeal } = recap;
  const tiles: Tile[] = [
    ...(topPayer
      ? [
          {
            key: "payer",
            tone: "blue" as const,
            label: t.topPayer,
            // The group never sees "Tôi": the picture carries the user's name when there is one.
            value: topPayer.isMe ? topPayer.name.trim() || vi.groups.me : topPayer.name,
            amount: topPayer.amount,
          },
        ]
      : []),
    {
      key: "day",
      tone: "orange",
      label: t.biggestDay,
      value: formatRecapDay(biggestDay.day),
      amount: biggestDay.amount,
    },
    {
      key: "largest",
      tone: "violet",
      label: t.largestExpense,
      value: nameOf(largestExpense),
      amount: largestExpense.amount,
    },
    ...(mostExpensiveMeal
      ? [
          {
            key: "meal",
            tone: "pink" as const,
            label: t.mostExpensiveMeal,
            value: nameOf(mostExpensiveMeal),
            amount: mostExpensiveMeal.amount,
          },
        ]
      : []),
  ];
  const dates = recap.startDate || recap.endDate ? formatGroupDates(recap.startDate, recap.endDate) : null;
  const money = (n: number) => formatMoney(n, recap.currency);
  const meta = [dates, t.people(recap.people), t.expenses(recap.expenses)].filter(Boolean).join(" · ");
  const categories = recap.categories.filter((c) => c.amount > 0);
  const barColors = categoryChartColors(
    categories.map((c) => c.name),
    colors.neutral,
  );

  return (
    // `collapsable={false}` keeps a native view to capture (#585).
    <View testID="trip-recap-image" collapsable={false} accessibilityLabel={t.imageLabel} style={styles.card}>
      <View style={styles.hero}>
        <GradientFill id="tripRecapHero" />
        <Text style={styles.name} testID="trip-recap-name">
          {recap.groupName}
        </Text>
        <Text style={styles.heroText} testID="trip-recap-meta">
          {meta}
        </Text>
        <Text style={styles.total} testID="trip-recap-total" numberOfLines={1} adjustsFontSizeToFit>
          {money(recap.total)}
        </Text>
        <Text style={styles.heroText} testID="trip-recap-average">
          {t.average(money(recap.average))}
        </Text>
      </View>

      <View style={styles.tiles}>
        {tiles.map((tile) => (
          <View
            key={tile.key}
            testID={`trip-recap-${tile.key}`}
            style={[styles.tile, { backgroundColor: pastels[tile.tone].bg }]}
          >
            <Text style={styles.tileLabel}>{tile.label}</Text>
            <Text style={styles.tileValue} numberOfLines={2}>
              {tile.value}
            </Text>
            <Text style={styles.tileAmount}>{money(tile.amount)}</Text>
          </View>
        ))}
      </View>

      {categories.length > 0 ? (
        <View style={styles.categories} testID="trip-recap-categories">
          <View style={styles.bar}>
            {categories.map((c, i) => (
              <View
                key={c.categoryId}
                testID={`trip-recap-bar-${i}`}
                style={{ flex: c.amount, backgroundColor: barColors[i] }}
              />
            ))}
          </View>
          <View style={styles.legend}>
            {categories.map((c, i) => (
              <View key={c.categoryId} style={styles.legendRow} testID={`trip-recap-category-${i}`}>
                <View style={[styles.dot, { backgroundColor: barColors[i] }]} />
                <Text style={styles.legendName}>{c.name}</Text>
                <Text style={styles.legendAmount}>{money(c.amount)}</Text>
              </View>
            ))}
          </View>
        </View>
      ) : null}
    </View>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    card: { backgroundColor: colors.surface, borderRadius: 20, overflow: "hidden" },
    hero: { paddingVertical: 20, paddingHorizontal: 16, alignItems: "center", gap: 4 },
    name: { fontFamily: fontFamily.bold, fontSize: 20, color: colors.onPrimary, textAlign: "center" },
    heroText: {
      fontFamily: fontFamily.regular,
      fontSize: fontSize.secondary,
      color: colors.onPrimary,
      textAlign: "center",
    },
    total: { marginTop: 6, fontFamily: fontFamily.bold, fontSize: 34, letterSpacing: -0.5, color: colors.onPrimary },
    tiles: { padding: 14, flexDirection: "row", flexWrap: "wrap", gap: 10 },
    // Two per row; a last tile on its own fills the row.
    tile: {
      flexGrow: 1,
      flexBasis: "45%",
      borderRadius: radii.card,
      paddingVertical: 12,
      paddingHorizontal: 14,
      gap: 3,
    },
    tileLabel: { fontFamily: fontFamily.regular, fontSize: fontSize.caption, color: colors.textMuted },
    tileValue: { fontFamily: fontFamily.bold, fontSize: fontSize.row, color: colors.text },
    tileAmount: { fontFamily: fontFamily.regular, fontSize: fontSize.secondary, color: colors.text },
    categories: { paddingHorizontal: 16, paddingBottom: 16, gap: 10 },
    bar: { flexDirection: "row", height: 12, borderRadius: 6, overflow: "hidden", gap: 2 },
    legend: { gap: 6 },
    legendRow: { flexDirection: "row", alignItems: "center", gap: 8 },
    dot: { width: 10, height: 10, borderRadius: 3 },
    legendName: { flex: 1, fontFamily: fontFamily.regular, fontSize: fontSize.secondary, color: colors.text },
    legendAmount: { fontFamily: fontFamily.semibold, fontSize: fontSize.secondary, color: colors.text },
  });
