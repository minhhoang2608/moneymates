import { StyleSheet, Text, View } from "react-native";

import { GradientFill } from "@/components/GradientButton";
import { PressableScale } from "@/components/PressableScale";
import { SkeletonCard } from "@/components/Skeleton";
import { ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon } from "@/components/icons";
import { vi } from "@/i18n/vi";
import { formatVnd } from "@/lib/money";
import type { HomeMonth } from "@/lib/stats/loadHomeMonth";
import { fontFamily, fontSize, radii } from "@/theme";
import { camera } from "@/theme/tokens";
import { useTheme, type Theme } from "@/theme/ThemeProvider";
import { useThemedStyles } from "@/theme/useThemedStyles";

import { CalendarGrid } from "./CalendarGrid";

type Props = {
  year: number;
  month: number;
  /** null until the first load finished: a skeleton shows instead. */
  data: HomeMonth | null;
  /** The data on screen belongs to the previous month while the new one loads. */
  stale: boolean;
  groupCount: number;
  today: number | null;
  mutedAfter: number | null;
  onPrevious: () => void;
  onNext: () => void;
  onOpenPicker: () => void;
  onDayPress: (date: string) => void;
};

/** Gradient header (month controls, my total, tiles) above the Monday-first day grid. */
export function HomeCalendar(p: Props) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const { data } = p;
  const summary = data?.summary;

  return (
    <View style={styles.card} accessibilityLabel={vi.home.calendarLabel(p.year, p.month)} testID="home-calendar">
      <View style={styles.header}>
        <GradientFill id="home-header-grad" />
        <View style={styles.nav}>
          <PressableScale
            testID="home-prev-month"
            accessibilityRole="button"
            accessibilityLabel={vi.home.previousMonth}
            onPress={p.onPrevious}
            style={styles.round}
          >
            <ChevronLeftIcon color={colors.onPrimary} size={20} />
          </PressableScale>
          <PressableScale
            testID="home-month-title"
            accessibilityRole="button"
            accessibilityLabel={vi.home.pickMonth}
            onPress={p.onOpenPicker}
            style={styles.titleButton}
          >
            <Text style={styles.title}>{vi.home.monthTitle(p.year, p.month)}</Text>
            <ChevronDownIcon color={colors.onPrimary} size={18} />
          </PressableScale>
          <PressableScale
            testID="home-next-month"
            accessibilityRole="button"
            accessibilityLabel={vi.home.nextMonth}
            onPress={p.onNext}
            style={styles.round}
          >
            <ChevronRightIcon color={colors.onPrimary} size={20} />
          </PressableScale>
        </View>
        <View style={[styles.totalBlock, p.stale ? styles.stale : null]}>
          <Text style={styles.total} testID="overview-expense">
            {formatVnd(summary?.total ?? 0)}
          </Text>
          <Text style={styles.subtitle} testID="home-subtitle">
            {p.groupCount > 0 ? vi.home.spentWithGroups(p.groupCount) : vi.home.spentNoGroup}
          </Text>
        </View>
        <View style={[styles.tiles, p.stale ? styles.stale : null]}>
          <View style={styles.tile}>
            <Text style={styles.tileLabel}>{vi.home.receivable}</Text>
            <Text style={styles.tileAmount} testID="overview-receivable">
              {formatVnd(summary?.receivable ?? 0)}
            </Text>
          </View>
          <View style={styles.tile}>
            <Text style={styles.tileLabel}>{vi.home.lastMonthSpent}</Text>
            <Text style={styles.tileAmount} testID="overview-last-expense">
              {formatVnd(summary?.previousTotal ?? 0)}
            </Text>
          </View>
        </View>
      </View>
      {data === null ? (
        <SkeletonCard testID="home-calendar-skeleton" />
      ) : (
        <CalendarGrid
          year={p.year}
          month={p.month}
          dayTotals={data.dayTotals}
          stale={p.stale}
          today={p.today}
          mutedAfter={p.mutedAfter}
          onDayPress={p.onDayPress}
          onSwipe={(dir) => (dir === 1 ? p.onNext() : p.onPrevious())}
        />
      )}
    </View>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    card: { backgroundColor: colors.surface, borderRadius: radii.hero, overflow: "hidden" },
    header: { paddingTop: 12, paddingHorizontal: 14, paddingBottom: 14, gap: 10, overflow: "hidden" },
    nav: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
    round: {
      width: 44,
      height: 44,
      borderRadius: 22,
      backgroundColor: camera.round,
      alignItems: "center",
      justifyContent: "center",
    },
    titleButton: { minHeight: 44, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 6 },
    title: { fontFamily: fontFamily.bold, fontSize: 17, color: colors.onPrimary },
    totalBlock: { alignItems: "center", gap: 2 },
    stale: { opacity: 0.6 },
    total: { fontFamily: fontFamily.bold, fontSize: fontSize.hero, letterSpacing: -0.5, color: colors.onPrimary },
    subtitle: { fontFamily: fontFamily.regular, fontSize: fontSize.secondary, color: colors.onPrimary },
    tiles: { flexDirection: "row", gap: 10 },
    tile: {
      flex: 1,
      backgroundColor: camera.round,
      borderRadius: radii.input,
      paddingVertical: 10,
      paddingHorizontal: 12,
      gap: 2,
    },
    tileLabel: { fontFamily: fontFamily.regular, fontSize: fontSize.caption, color: colors.onPrimary },
    tileAmount: { fontFamily: fontFamily.semibold, fontSize: 16, color: colors.onPrimary },
  });
