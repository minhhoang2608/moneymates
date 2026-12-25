import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { donutCenterPadding, donutTotalFontSize, usableWidth } from "@/components/stats/donutTotalLayout";
import { PressableScale } from "@/components/PressableScale";
import Svg, { Circle, G } from "react-native-svg";

import { SheetPicker } from "@/components/transaction/SheetPicker";
import { UnconvertedRow } from "@/components/summary/UnconvertedRow";
import { useRepositories } from "@/db/RepositoriesProvider";
import { useOwnCurrencies } from "@/hooks/useOwnCurrencies";
import { vi } from "@/i18n/vi";
import { monthNumber, recentMonths } from "@/lib/history/filter";
import { formatVnd } from "@/lib/money";
import { GradientFill } from "@/components/GradientButton";
import { categoryChartColors } from "@/lib/stats/categoryColors";
import { formatMillions } from "@/lib/stats/formatMillions";
import { loadCategoryBreakdown, loadMonthlyTrendDetail } from "@/lib/stats/loadStats";
import { monthKeyOf } from "@/lib/stats/monthKey";
import type { Unconverted } from "@/lib/stats/fxTotals";
import type { Breakdown } from "@/lib/stats/breakdown";
import type { TrendPoint } from "@/lib/stats/trend";
import { useExpenseChanges } from "@/stores/expenseChanges";
import { fontFamily, fontSize, layout, radii } from "@/theme";
import { useTheme, type Theme } from "@/theme/ThemeProvider";
import { useThemedStyles } from "@/theme/useThemedStyles";

const BAR_MAX = 100;

function Donut({ breakdown, itemColors }: { breakdown: Breakdown; itemColors: string[] }) {
  const pcts = breakdown.items.map((item) => (item.amount / breakdown.total) * 100);
  return (
    <Svg width={132} height={132} viewBox="0 0 42 42">
      <G rotation={-90} origin="21, 21">
        {breakdown.items.map((item, i) => (
          <Circle
            key={item.category}
            testID={`stats-donut-${i}`}
            cx={21}
            cy={21}
            r={15.9155}
            fill="none"
            stroke={itemColors[i]}
            strokeWidth={6}
            strokeDasharray={`${pcts[i]} ${100 - pcts[i]}`}
            strokeDashoffset={-pcts.slice(0, i).reduce((a, b) => a + b, 0)}
          />
        ))}
      </G>
    </Svg>
  );
}

export default function StatsScreen() {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { fontScale } = useWindowDimensions();
  const repos = useRepositories();
  const [now] = useState(() => new Date());
  const months = useMemo(() => recentMonths(now), [now]);
  const { month: monthParam } = useLocalSearchParams<{ month?: string }>();
  const [month, setMonth] = useState(() =>
    monthParam && months.includes(monthParam) ? monthParam : monthKeyOf(now.toISOString()),
  );
  const { own } = useOwnCurrencies();
  const [groupNames, setGroupNames] = useState<ReadonlyMap<string, string>>(new Map());
  const [pickerOpen, setPickerOpen] = useState(false);
  const [breakdown, setBreakdown] = useState<Breakdown | null>(null);
  const [trend, setTrend] = useState<TrendPoint[]>([]);
  const [unconverted, setUnconverted] = useState<Unconverted[]>([]);
  const version = useExpenseChanges((s) => s.version); // Mate saves over this page without a focus change

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      Promise.all([
        loadCategoryBreakdown(repos, month, "expense"),
        loadMonthlyTrendDetail(repos, month),
        repos.groups.listGroups(),
      ]).then(([b, t, gs]) => {
        if (!alive) return;
        setBreakdown(b);
        setTrend(t.points);
        setUnconverted(b.unconverted);
        setGroupNames(new Map(gs.map((g) => [g.id, g.name])));
      });
      return () => {
        alive = false;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [repos, month, version]),
  );

  const itemColors = breakdown
    ? categoryChartColors(
        breakdown.items.map((i) => i.category),
        colors.neutral,
      )
    : [];
  const empty = breakdown !== null && breakdown.total === 0;
  const trendMax = Math.max(1, ...trend.map((p) => p.total));

  return (
    <View style={styles.root} testID="screen-stats">
      <View testID="screen-header" style={[styles.header, { paddingTop: insets.top, height: 64 + insets.top }]}>
        <PressableScale
          testID="stats-back"
          accessibilityRole="button"
          accessibilityLabel={vi.stats.back}
          onPress={() => router.back()}
          style={styles.back}
        >
          <Text style={styles.backText}>‹</Text>
        </PressableScale>
        <Text style={styles.title}>{vi.stats.title}</Text>
        <PressableScale testID="stats-month-button" onPress={() => setPickerOpen(true)} style={styles.chip}>
          <Text style={styles.chipText}>{vi.stats.month(monthNumber(month))}</Text>
        </PressableScale>
      </View>
      <ScrollView contentContainerStyle={styles.scroll}>
        {empty ? (
          <Text style={styles.empty} testID="stats-empty">
            {vi.stats.empty}
          </Text>
        ) : null}

        {unconverted.length > 0 ? (
          <UnconvertedRow
            testID="stats-unconverted-row"
            items={unconverted}
            groups={groupNames}
            own={own}
            onPress={(id) => router.push({ pathname: "/group/edit", params: { id } })}
          />
        ) : null}

        {breakdown ? (
          <>
            {!empty ? (
              <View style={styles.card} testID="stats-breakdown">
                <View style={styles.donutRow} testID="stats-donut-row">
                  <View style={styles.donut}>
                    <Donut breakdown={breakdown} itemColors={itemColors} />
                    <View style={styles.donutCenter} pointerEvents="none">
                      <Text style={styles.donutLabel} numberOfLines={1}>
                        {vi.stats.totalExpense}
                      </Text>
                      <Text
                        style={[
                          styles.donutTotal,
                          { fontSize: donutTotalFontSize(formatVnd(breakdown.total), fontScale) },
                        ]}
                        testID="stats-total"
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.5}
                      >
                        {formatVnd(breakdown.total)}
                      </Text>
                    </View>
                  </View>
                  <View style={styles.legend}>
                    {breakdown.items.map((item, i) => (
                      <View key={item.category} style={styles.legendRow} testID={`stats-category-${i}`}>
                        <View testID={`stats-dot-${i}`} style={[styles.dot, { backgroundColor: itemColors[i] }]} />
                        <Text style={styles.legendName}>{item.category}</Text>
                        <Text style={styles.legendPct}>{Math.round((item.amount * 100) / breakdown.total)}%</Text>
                      </View>
                    ))}
                  </View>
                </View>
                <Text style={styles.note} testID="stats-group-share">
                  {vi.stats.groupShareNote}
                </Text>
              </View>
            ) : null}

            <View style={styles.card} testID="stats-trend">
              <View style={styles.trendHead}>
                <Text style={styles.cardTitle}>{vi.stats.trendTitle}</Text>
                <Text style={styles.note}>{vi.stats.trendUnit}</Text>
              </View>
              <View style={styles.bars}>
                {trend.map((p, i) => {
                  const current = p.month === month;
                  return (
                    <View key={p.month} style={styles.barCol}>
                      <Text style={current ? styles.barValueCurrent : styles.barValue}>{formatMillions(p.total)}</Text>
                      <View
                        testID={`stats-trend-bar-${i}`}
                        style={[
                          styles.bar,
                          {
                            height: Math.round((p.total / trendMax) * BAR_MAX),
                            backgroundColor: current ? undefined : colors.primarySoft,
                          },
                        ]}
                      >
                        {current ? <GradientFill id="statsTrendCurrent" testID="stats-trend-current-gradient" /> : null}
                      </View>
                    </View>
                  );
                })}
              </View>
              <View style={styles.bars}>
                {trend.map((p) => (
                  <Text key={p.month} style={styles.barLabel}>
                    {vi.stats.monthLabel(monthNumber(p.month))}
                  </Text>
                ))}
              </View>
            </View>
          </>
        ) : null}
      </ScrollView>
      <SheetPicker
        visible={pickerOpen}
        title={vi.stats.monthPickerTitle}
        options={months.map((m) => ({
          key: m,
          label: vi.stats.monthOption(monthNumber(m), m.slice(0, 4)),
          testID: `stats-pick-month-${m}`,
        }))}
        selectedKey={month}
        onSelect={(k) => {
          setMonth(k);
          setPickerOpen(false);
        }}
        onClose={() => setPickerOpen(false)}
      />
    </View>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.background },
    header: { height: 64, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 8 },
    back: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
    backText: { fontFamily: fontFamily.bold, fontSize: 28, color: colors.text },
    title: { flex: 1, fontFamily: fontFamily.semibold, fontSize: fontSize.title, color: colors.text },
    chip: {
      height: 36,
      paddingHorizontal: 12,
      borderRadius: 18,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      justifyContent: "center",
    },
    chipText: { fontFamily: fontFamily.semibold, fontSize: fontSize.secondary, color: colors.text },
    scroll: { paddingHorizontal: layout.screenPadding, paddingBottom: layout.bottomBarClearance, gap: 14 },
    card: { backgroundColor: colors.surface, borderRadius: radii.card, padding: 16, gap: 14 },
    cardTitle: { fontFamily: fontFamily.semibold, fontSize: fontSize.title, color: colors.text },
    donutRow: { flexDirection: "row", gap: 16, alignItems: "center" },
    donut: { width: 132, height: 132, flex: 0 },
    donutCenter: {
      position: "absolute",
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: donutCenterPadding(),
    },
    donutLabel: { fontFamily: fontFamily.regular, fontSize: 11, color: colors.textMuted, maxWidth: usableWidth() },
    donutTotal: {
      fontFamily: fontFamily.bold,
      fontSize: 15,
      color: colors.text,
      textAlign: "center",
      maxWidth: usableWidth(),
    },
    legend: { flex: 1, gap: 8 },
    legendRow: { flexDirection: "row", alignItems: "center", gap: 8 },
    dot: { width: 10, height: 10, borderRadius: 3 },
    legendName: { flex: 1, fontFamily: fontFamily.regular, fontSize: fontSize.secondary, color: colors.text },
    legendPct: { fontFamily: fontFamily.semibold, fontSize: fontSize.secondary, color: colors.text },
    note: { fontFamily: fontFamily.regular, fontSize: fontSize.caption, color: colors.textMuted },
    trendHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" },
    bars: { flexDirection: "row", gap: 14, alignItems: "flex-end" },
    barCol: { flex: 1, alignItems: "center", gap: 4, justifyContent: "flex-end", height: BAR_MAX + 20 },
    bar: { width: "100%", borderTopLeftRadius: 6, borderTopRightRadius: 6, overflow: "hidden" },
    barValue: { fontFamily: fontFamily.regular, fontSize: 11, color: colors.textMuted },
    barValueCurrent: { fontFamily: fontFamily.bold, fontSize: 11, color: colors.text },
    barLabel: { flex: 1, textAlign: "center", fontFamily: fontFamily.regular, fontSize: 11, color: colors.textMuted },
    empty: {
      fontFamily: fontFamily.regular,
      fontSize: fontSize.body,
      color: colors.textMuted,
      paddingVertical: 24,
      textAlign: "center",
    },
  });
