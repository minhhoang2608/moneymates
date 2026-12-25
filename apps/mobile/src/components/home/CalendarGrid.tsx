import { memo, useEffect, useLayoutEffect, useRef, useState } from "react";
import { PanResponder, StyleSheet, Text, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";

import { PressableScale } from "@/components/PressableScale";
import { vi } from "@/i18n/vi";
import { durations, useReduceMotion } from "@/lib/motion";
import { buildMonthGrid } from "@/lib/stats/calendarGrid";
import { formatShortAmount } from "@/lib/stats/formatShortAmount";
import { fontFamily } from "@/theme";
import { useThemedStyles } from "@/theme/useThemedStyles";
import type { Theme } from "@/theme/ThemeProvider";

export const SWIPE_DISTANCE = 50;

/** -1 = previous month (swipe right), 1 = next month (swipe left), 0 = not a horizontal swipe. */
export function swipeDirection(dx: number, dy: number): -1 | 0 | 1 {
  if (Math.abs(dx) < SWIPE_DISTANCE || Math.abs(dx) < Math.abs(dy) * 1.5) return 0;
  return dx < 0 ? 1 : -1;
}

type Props = {
  year: number;
  month: number;
  /** My share per day of the month, integer VND. */
  dayTotals: Record<number, number>;
  /** Day of this month that is today (outlined), or null. */
  today: number | null;
  /** Days after this one are drawn muted; null when none are. */
  mutedAfter: number | null;
  /** The totals still belong to the previous month: cells are drawn without amounts until the new ones arrive. */
  stale?: boolean;
  onDayPress: (date: string) => void;
  onSwipe: (direction: -1 | 1) => void;
};

type DayProps = {
  day: number;
  month: number;
  date: string;
  total: number;
  isToday: boolean;
  muted: boolean;
  onPress: (date: string) => void;
};

const DayCell = memo(function DayCell({ day, month, date, total, isToday, muted, onPress }: DayProps) {
  const styles = useThemedStyles(makeStyles);
  const has = total > 0;
  return (
    <View style={styles.cellSlot}>
      <PressableScale
        testID={`home-day-${day}`}
        accessibilityRole="button"
        accessibilityLabel={
          has ? vi.home.dayWithAmount(day, month, formatShortAmount(total)) : vi.home.dayEmpty(day, month)
        }
        onPress={() => onPress(date)}
        style={[styles.cell, has ? styles.cellActive : null, isToday ? styles.cellToday : null]}
      >
        <Text style={[styles.dayText, muted && !has ? styles.dayMuted : null, has || isToday ? styles.dayBold : null]}>
          {day}
        </Text>
        {has ? <Text style={styles.amount}>{formatShortAmount(total)}</Text> : null}
      </PressableScale>
    </View>
  );
});

/** Weekday row and Monday-first day cells of one month. Swipe left/right moves the month. */
export const CalendarGrid = memo(function CalendarGrid(props: Props) {
  const { year, month, dayTotals, today, mutedAfter, onDayPress, stale = false } = props;
  const styles = useThemedStyles(makeStyles);
  const reduceMotion = useReduceMotion();
  const swipeRef = useRef(props.onSwipe);
  useEffect(() => {
    swipeRef.current = props.onSwipe;
  });

  const [pan] = useState(() =>
    PanResponder.create({
      onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
      onPanResponderRelease: (_e, g) => {
        const dir = swipeDirection(g.dx, g.dy);
        if (dir !== 0) swipeRef.current(dir);
      },
    }),
  );

  // Fade the new month in on the UI thread (skipped with reduce motion).
  const fade = useSharedValue(1);
  const key = `${year}-${month}`;
  const lastKey = useRef(key);
  // A layout effect runs before the new month is painted, so the cells never show once in full and then fade.
  useLayoutEffect(() => {
    if (lastKey.current === key) return;
    lastKey.current = key;
    if (reduceMotion) return;
    fade.set(0.5);
    fade.set(withTiming(1, { duration: durations.base }));
  }, [key, reduceMotion, fade]);
  const animated = useAnimatedStyle(() => ({ opacity: fade.value }));

  const { blanks, days } = buildMonthGrid(year, month);
  const mm = String(month).padStart(2, "0");
  const cells = [];
  for (let i = 0; i < blanks; i++) cells.push(<View key={`b${i}`} style={styles.cellSlot} />);
  for (let d = 1; d <= days; d++) {
    cells.push(
      <DayCell
        key={d}
        day={d}
        month={month}
        date={`${year}-${mm}-${String(d).padStart(2, "0")}`}
        total={stale ? 0 : (dayTotals[d] ?? 0)}
        isToday={today === d}
        muted={mutedAfter !== null && d > mutedAfter}
        onPress={onDayPress}
      />,
    );
  }

  return (
    <Animated.View style={[styles.grid, animated]} testID="home-calendar-grid" {...pan.panHandlers}>
      {vi.home.weekdays.map((w) => (
        <View key={w} style={styles.cellSlot}>
          <Text style={styles.weekday}>{w}</Text>
        </View>
      ))}
      {cells}
    </Animated.View>
  );
});

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    grid: { flexDirection: "row", flexWrap: "wrap", paddingHorizontal: 8, paddingVertical: 10, rowGap: 4 },
    cellSlot: { width: `${100 / 7}%`, paddingHorizontal: 1.5 },
    weekday: {
      textAlign: "center",
      fontFamily: fontFamily.semibold,
      fontSize: 12,
      color: colors.textMuted,
    },
    cell: {
      height: 46,
      borderRadius: 12,
      borderWidth: 1.5,
      borderColor: "transparent",
      alignItems: "center",
      justifyContent: "center",
      gap: 1,
    },
    cellActive: { backgroundColor: colors.primarySoft },
    cellToday: { borderColor: colors.primary },
    dayText: { fontFamily: fontFamily.regular, fontSize: 14, color: colors.text },
    dayMuted: { color: colors.textMuted },
    dayBold: { fontFamily: fontFamily.semibold },
    amount: { fontFamily: fontFamily.semibold, fontSize: 11, color: colors.primary },
  });
