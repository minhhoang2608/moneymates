import { useFocusEffect, useRouter } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import Animated from "react-native-reanimated";

import { GradientButton } from "@/components/GradientButton";
import { PressableScale } from "@/components/PressableScale";
import { SkeletonCard, SkeletonListCard } from "@/components/Skeleton";
import { HomeCalendar } from "@/components/home/HomeCalendar";
import { DaySheet } from "@/components/home/DaySheet";
import { MonthYearPicker } from "@/components/home/MonthYearPicker";
import { RecentExpenseRow } from "@/components/home/RecentExpenseRow";
import { UnconvertedRow } from "@/components/summary/UnconvertedRow";
import { WarningIcon } from "@/components/icons";
import { useRepositories } from "@/db/RepositoriesProvider";
import { prefetchDay, useDayExpenses } from "@/hooks/useDayExpenses";
import { prefetchGroupsList } from "@/hooks/useGroupsList";
import { prefetchHistoryFirst } from "@/lib/history/loadHistoryFirst";
import { useGroupFx } from "@/hooks/useGroupFx";
import { useHomeMonth } from "@/hooks/useHomeMonth";
import { vi } from "@/i18n/vi";
import { fadeInProps, useReduceMotion } from "@/lib/motion";
import { currentVnMonth, shiftMonth, vnToday, type YearMonth } from "@/lib/stats/calendarGrid";
import { monthKeyFor } from "@/lib/stats/homeCalendar";
import { formatCompactVnd } from "@/lib/stats/formatCompactVnd";
import { categoryChartColors } from "@/lib/stats/categoryColors";
import { loadOverview, type OverviewData } from "@/lib/stats/loadOverview";
import { fontFamily, fontSize, layout, radii } from "@/theme";
import { useDataVersion } from "@/stores/dataVersion";
import { useExpenseChanges } from "@/stores/expenseChanges";
import { useTheme, type Theme } from "@/theme/ThemeProvider";
import { useThemedStyles } from "@/theme/useThemedStyles";

/** Prefetches on Home start this long after the first render. */
const PREFETCH_AFTER_PAINT_MS = 400;

export default function OverviewScreen() {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const router = useRouter();
  const reduceMotion = useReduceMotion();
  const fade = fadeInProps(reduceMotion);
  const repos = useRepositories();
  const { profile } = repos;
  const [data, setData] = useState<OverviewData | null>(null);
  const [name, setName] = useState("");
  const [alertOn, setAlertOn] = useState(true);
  const [groupCount, setGroupCount] = useState<number | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [selected, setSelected] = useState<YearMonth>(() => currentVnMonth(new Date()));
  const today = useMemo(() => vnToday(new Date()), []);
  const todayDate = `${today.year}-${String(today.month).padStart(2, "0")}-${String(today.day).padStart(2, "0")}`;
  const isCurrentMonth = selected.year === today.year && selected.month === today.month;
  const selectedKey = monthKeyFor(selected.year, selected.month);
  const homeMonth = useHomeMonth(selected);
  const version = useExpenseChanges((s) => s.version); // Mate saves over this page without a focus change

  // One loader for the overview, the profile, the alert setting and the group count. A focus with the same key as the
  // last load (no write, no month change) does nothing: no query and no state update.
  const loadedKey = useRef<string | null>(null);
  const dataVersion = useDataVersion((s) => s.version);
  useFocusEffect(
    useCallback(() => {
      const key = `${selectedKey}|${dataVersion}|${version}`;
      if (loadedKey.current === key) return;
      let alive = true;
      Promise.all([
        loadOverview(repos, isCurrentMonth ? {} : { now: new Date(`${selectedKey}-15T00:00:00Z`) }),
        profile.getProfile(),
        repos.preferences.getAlertOverLastMonth(),
        repos.groups.countGroups(),
      ]).then(([d, p, a, n]) => {
        if (!alive) return;
        loadedKey.current = key;
        setData(d);
        setName(p.display_name);
        setAlertOn(a);
        setGroupCount(n);
      });
      return () => {
        alive = false;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [repos, profile, isCurrentMonth, selectedKey, version, dataVersion]),
  );

  // After the first paint: warm what the first taps need (groups for the day popup, today's day, Lịch sử), so they
  // render from the cache. Nothing here runs before the first frame, so the cold start is not slowed.
  const queryClient = useQueryClient();
  useEffect(() => {
    // Two frames after mount, so the first paint is never delayed.
    const timer = setTimeout(() => {
      const { version: dv } = useDataVersion.getState();
      const changes = useExpenseChanges.getState().version;
      void prefetchGroupsList(queryClient, repos, dv, changes);
      void prefetchDay(queryClient, repos, todayDate, changes + dv);
      void prefetchHistoryFirst(queryClient, repos, dv, changes);
    }, PREFETCH_AFTER_PAINT_MS);
    return () => clearTimeout(timer);
  }, [queryClient, repos, todayDate]);

  const goTo = useCallback((delta: number) => setSelected((s) => shiftMonth(s, delta)), []);
  const onPrevious = useCallback(() => goTo(-1), [goTo]);
  const onNext = useCallback(() => goTo(1), [goTo]);
  const onOpenPicker = useCallback(() => setPickerOpen(true), []);
  const [dayOpen, setDayOpen] = useState<string | null>(null);
  const day = useDayExpenses(dayOpen);
  const { groupFx, own } = useGroupFx();
  const groupNameMap = useMemo(() => new Map([...groupFx].map(([id, g]) => [id, g.name])), [groupFx]);
  const openGroupRate = useCallback(
    (id: string) => {
      setDayOpen(null);
      router.push({ pathname: "/group/edit", params: { id } });
    },
    [router],
  );
  const onDayPress = useCallback((date: string) => setDayOpen(date), []);
  const closeDay = useCallback(() => setDayOpen(null), []);
  const openExpense = useCallback(
    (id: string) => {
      setDayOpen(null);
      router.push(`/transaction/${id}`);
    },
    [router],
  );
  const openHistory = useCallback(
    (date: string) => {
      setDayOpen(null);
      router.push({ pathname: "/history", params: { date } });
    },
    [router],
  );
  const addForDay = useCallback(
    (date: string) => {
      setDayOpen(null);
      router.push({ pathname: "/transaction/new", params: { date } });
    },
    [router],
  );

  const openStats = () => router.push({ pathname: "/stats", params: { month: data?.month ?? selectedKey } });

  const showToday = isCurrentMonth ? today.day : null;
  const mutedAfter = isCurrentMonth
    ? today.day
    : selected.year * 12 + selected.month > today.year * 12 + today.month
      ? 0
      : null;

  const o = data?.overview;
  // The banner says "tháng này", so it only belongs to the current month.
  const showAlert = alertOn && isCurrentMonth && o !== undefined && data?.month === selectedKey && o.alert !== "none";
  const topTotal = o ? o.top.reduce((a, c) => a + c.amount, 0) : 0;
  const otherAmount = o ? Math.max(0, o.expenseTotal - topTotal) : 0;
  const bannerParts =
    o && o.alert === "down" ? vi.overview.bannerDownParts(o.percent) : vi.overview.bannerUpParts(o?.percent ?? 0);
  const legendRows = o
    ? Array.from({ length: Math.ceil(o.top.length / 2) }, (_, r) => o.top.slice(r * 2, r * 2 + 2))
    : [];
  const bar = o ? [...o.top.map((c) => c.amount), ...(otherAmount > 0 ? [otherAmount] : [])] : [];
  const barColors = o
    ? categoryChartColors([...o.top.map((c) => c.category), ...(otherAmount > 0 ? ["Khác"] : [])], colors.neutral)
    : [];

  return (
    <View style={styles.root} testID="screen-overview">
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={styles.greeting}>{vi.overview.greeting(name)}</Text>
        <HomeCalendar
          year={selected.year}
          month={selected.month}
          data={homeMonth.data ?? null}
          stale={homeMonth.isPlaceholderData}
          groupCount={groupCount ?? 0}
          today={showToday}
          mutedAfter={mutedAfter}
          onPrevious={onPrevious}
          onNext={onNext}
          onOpenPicker={onOpenPicker}
          onDayPress={onDayPress}
        />

        {homeMonth.data && homeMonth.data.summary.unconverted.length > 0 ? (
          <View style={homeMonth.isPlaceholderData ? styles.stale : undefined}>
            <UnconvertedRow
              testID="home-unconverted-row"
              items={homeMonth.data.summary.unconverted}
              groups={groupNameMap}
              own={own}
              onPress={openGroupRate}
            />
          </View>
        ) : null}

        {groupCount === 0 ? (
          <View style={styles.startCard} testID="home-start-group">
            <Text style={styles.startTitle}>{vi.home.emptyTitle}</Text>
            <Text style={styles.startBody}>{vi.home.emptyBody}</Text>
            <GradientButton
              label={vi.home.createGroup}
              testID="home-create-group"
              onPress={() => router.push("/group/edit")}
            />
          </View>
        ) : null}

        {data === null ? (
          <>
            <SkeletonCard testID="overview-skeleton" />
            <SkeletonListCard testID="overview-recent-skeleton" count={3} />
          </>
        ) : (
          <>
            {showAlert ? (
              <Animated.View style={styles.banner} testID="overview-banner" accessibilityRole="alert" {...fade}>
                <View style={styles.bannerIcon}>
                  <WarningIcon color={colors.warningText} size={20} />
                </View>
                <Text style={styles.bannerText}>
                  {bannerParts.before}
                  <Text style={styles.bannerPercent}>{bannerParts.percent}</Text>
                  {bannerParts.after}
                </Text>
              </Animated.View>
            ) : null}

            {o ? (
              <Animated.View style={styles.card} testID="overview-top" {...fade}>
                <View style={styles.cardHead}>
                  <Text style={styles.cardTitle}>{vi.overview.topCategories}</Text>
                  <PressableScale
                    testID="overview-stats-link"
                    accessibilityRole="button"
                    onPress={openStats}
                    style={styles.linkBtn}
                  >
                    <Text style={styles.link}>{vi.overview.statsLink}</Text>
                  </PressableScale>
                </View>
                {o.top.length === 0 ? (
                  <Text style={styles.empty} testID="overview-top-empty">
                    {vi.overview.topEmpty}
                  </Text>
                ) : (
                  <PressableScale
                    testID="overview-top-open"
                    accessibilityRole="button"
                    accessibilityLabel={vi.overview.statsLink}
                    onPress={openStats}
                    style={styles.topBody}
                  >
                    <View style={styles.stack}>
                      {bar.map((amount, i) => (
                        <View
                          key={i}
                          testID={`overview-top-bar-${i}`}
                          style={{ flex: amount, backgroundColor: barColors[i] }}
                        />
                      ))}
                    </View>
                    <View style={styles.legend}>
                      {legendRows.map((row, r) => (
                        <View key={r} style={styles.legendRow}>
                          {row.map((c, j) => {
                            const i = r * 2 + j;
                            return (
                              <View key={c.category} style={styles.legendCell} testID={`overview-top-${i}`}>
                                <View
                                  testID={`overview-top-dot-${i}`}
                                  style={[styles.dot, { backgroundColor: barColors[i] }]}
                                />
                                <Text style={styles.legendName}>{c.category}</Text>
                                <Text style={styles.legendAmount}>{formatCompactVnd(c.amount)}</Text>
                              </View>
                            );
                          })}
                          {row.length < 2 ? <View style={styles.legendCell} /> : null}
                        </View>
                      ))}
                    </View>
                  </PressableScale>
                )}
              </Animated.View>
            ) : null}

            <Animated.View style={styles.recentCard} testID="overview-recent" {...fade}>
              <View style={styles.cardHead}>
                <Text style={styles.cardTitle}>{vi.overview.recent}</Text>
                <PressableScale
                  testID="overview-see-all"
                  accessibilityRole="button"
                  onPress={() => router.push("/history")}
                  style={styles.linkBtn}
                >
                  <Text style={styles.link}>{vi.overview.seeAll}</Text>
                </PressableScale>
              </View>
              <View testID="overview-recent-list">
                {data && !data.hasAny ? <Text style={styles.empty}>{vi.overview.empty}</Text> : null}
                {data?.recent.map((t) => (
                  <PressableScale
                    key={t.id}
                    testID={`overview-open-${t.id}`}
                    accessibilityRole="button"
                    onPress={() => router.push(`/transaction/${t.id}`)}
                  >
                    <RecentExpenseRow expense={t} fx={groupFx} own={own} />
                  </PressableScale>
                ))}
              </View>
            </Animated.View>
          </>
        )}
      </ScrollView>
      <DaySheet
        date={dayOpen}
        rows={day.rows}
        loaded={day.loaded}
        groupNames={day.groupNames}
        categoryNames={day.categoryNames}
        categoryTiles={day.categoryTiles}
        payers={day.payers}
        groupFx={day.groupFx}
        own={day.own}
        onAddRate={openGroupRate}
        onChangeDate={setDayOpen}
        onClose={closeDay}
        onOpenExpense={openExpense}
        onOpenHistory={openHistory}
        onAdd={addForDay}
      />
      <MonthYearPicker
        visible={pickerOpen}
        year={selected.year}
        month={selected.month}
        onSelect={(year, month) => {
          setSelected({ year, month });
          setPickerOpen(false);
        }}
        onClose={() => setPickerOpen(false)}
      />
    </View>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    root: { flex: 1, paddingTop: 56, backgroundColor: colors.background },
    scroll: { paddingHorizontal: layout.screenPadding, paddingBottom: layout.bottomBarClearance, gap: 16 },
    stale: { opacity: 0.6 },
    greeting: { fontFamily: fontFamily.bold, fontSize: 20, color: colors.text },
    banner: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: 10,
      backgroundColor: colors.warningBg,
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: radii.button,
      paddingVertical: 10,
      paddingHorizontal: 14,
    },
    bannerIcon: { marginTop: 1 },
    bannerText: {
      flex: 1,
      fontFamily: fontFamily.regular,
      fontSize: fontSize.secondary,
      lineHeight: 19,
      color: colors.warningText,
    },
    bannerPercent: { fontFamily: fontFamily.bold },
    card: {
      backgroundColor: colors.surface,
      borderRadius: radii.card,
      paddingTop: 10,
      paddingHorizontal: 16,
      paddingBottom: 14,
    },
    topBody: { paddingTop: 10, gap: 10 },
    recentCard: {
      backgroundColor: colors.surface,
      borderRadius: radii.card,
      paddingVertical: 8,
      paddingHorizontal: 16,
    },
    cardHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
    cardTitle: { fontFamily: fontFamily.semibold, fontSize: fontSize.row, color: colors.text },
    linkBtn: { minHeight: 32, justifyContent: "center" },
    link: { fontFamily: fontFamily.semibold, fontSize: fontSize.secondary, color: colors.primary },
    stack: { flexDirection: "row", height: 10, borderRadius: 5, overflow: "hidden", gap: 2 },
    legend: { gap: 8 },
    legendRow: { flexDirection: "row", columnGap: 16 },
    legendCell: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8 },
    dot: { width: 10, height: 10, borderRadius: 3 },
    legendName: { flex: 1, fontFamily: fontFamily.regular, fontSize: fontSize.secondary, color: colors.text },
    legendAmount: { fontFamily: fontFamily.semibold, fontSize: fontSize.secondary, color: colors.text },
    startCard: {
      backgroundColor: colors.surface,
      borderRadius: radii.card,
      paddingVertical: 18,
      paddingHorizontal: 16,
      gap: 10,
      alignItems: "stretch",
    },
    startTitle: { fontFamily: fontFamily.semibold, fontSize: 16, color: colors.text, textAlign: "center" },
    startBody: {
      fontFamily: fontFamily.regular,
      fontSize: fontSize.secondary,
      lineHeight: 19,
      color: colors.textMuted,
      textAlign: "center",
    },
    empty: { fontFamily: fontFamily.regular, fontSize: fontSize.body, color: colors.textMuted, paddingVertical: 16 },
  });
