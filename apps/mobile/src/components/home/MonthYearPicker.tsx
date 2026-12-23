import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { AnimatedSheet } from "@/components/AnimatedSheet";
import { GradientFill } from "@/components/GradientButton";
import { PressableScale } from "@/components/PressableScale";
import { ChevronLeftIcon, ChevronRightIcon, CloseIcon } from "@/components/icons";
import { useHomeYearTotals } from "@/hooks/useHomeMonth";
import { vi } from "@/i18n/vi";
import { formatShortAmount } from "@/lib/stats/formatShortAmount";
import { fontFamily, radii } from "@/theme";
import { useTheme, type Theme } from "@/theme/ThemeProvider";
import { useThemedStyles } from "@/theme/useThemedStyles";

const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);

/** Bottom sheet: pick any month of any year; tiles show my share of that month. */
export function MonthYearPicker({
  visible,
  year,
  month,
  onSelect,
  onClose,
}: {
  visible: boolean;
  /** The month the calendar currently shows. */
  year: number;
  month: number;
  onSelect: (year: number, month: number) => void;
  onClose: () => void;
}) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const [shownYear, setShownYear] = useState(year);
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) setShownYear(year);
  }
  const totals = useHomeYearTotals(shownYear, visible).data ?? {};

  return (
    <AnimatedSheet
      visible={visible}
      onClose={onClose}
      variant="sheet"
      testID="month-picker"
      backdropLabel={vi.home.picker.close}
    >
      <View style={styles.sheet}>
        <View style={styles.head}>
          <Text style={styles.title} accessibilityRole="header">
            {vi.home.picker.title}
          </Text>
          <PressableScale
            testID="month-picker-close"
            accessibilityRole="button"
            accessibilityLabel={vi.home.picker.close}
            onPress={onClose}
            style={styles.round}
          >
            <CloseIcon color={colors.text} size={18} />
          </PressableScale>
        </View>
        <View style={styles.yearRow}>
          <PressableScale
            testID="month-picker-prev-year"
            accessibilityRole="button"
            accessibilityLabel={vi.home.picker.previousYear}
            onPress={() => setShownYear((y) => y - 1)}
            style={styles.round}
          >
            <ChevronLeftIcon color={colors.text} size={20} />
          </PressableScale>
          <Text style={styles.year} testID="month-picker-year">
            {shownYear}
          </Text>
          <PressableScale
            testID="month-picker-next-year"
            accessibilityRole="button"
            accessibilityLabel={vi.home.picker.nextYear}
            onPress={() => setShownYear((y) => y + 1)}
            style={styles.round}
          >
            <ChevronRightIcon color={colors.text} size={20} />
          </PressableScale>
        </View>
        <View style={styles.grid}>
          {MONTHS.map((m) => {
            const total = totals[m] ?? 0;
            const selected = shownYear === year && m === month;
            const mm = String(m).padStart(2, "0");
            return (
              <View key={m} style={styles.slot}>
                <PressableScale
                  testID={`month-picker-${shownYear}-${mm}`}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => onSelect(shownYear, m)}
                  style={[styles.tile, total > 0 ? styles.tileActive : null]}
                >
                  {selected ? <GradientFill id={`month-picker-grad-${m}`} /> : null}
                  <Text style={[styles.tileMonth, selected ? styles.onGradient : total > 0 ? styles.tileText : null]}>
                    {vi.home.picker.month(m)}
                  </Text>
                  <Text
                    style={[styles.tileAmount, selected ? styles.onGradient : total > 0 ? styles.tileAccent : null]}
                  >
                    {total > 0 ? formatShortAmount(total) : "0đ"}
                  </Text>
                </PressableScale>
              </View>
            );
          })}
        </View>
      </View>
    </AnimatedSheet>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    sheet: {
      backgroundColor: colors.surface,
      borderTopLeftRadius: radii.sheet,
      borderTopRightRadius: radii.sheet,
      paddingTop: 18,
      paddingHorizontal: 20,
      paddingBottom: 28,
      gap: 12,
    },
    head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
    title: { fontFamily: fontFamily.bold, fontSize: 17, color: colors.text },
    round: {
      width: 44,
      height: 44,
      borderRadius: 22,
      backgroundColor: colors.segmentBg,
      alignItems: "center",
      justifyContent: "center",
    },
    yearRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 20 },
    year: { fontFamily: fontFamily.bold, fontSize: 20, color: colors.text },
    grid: { flexDirection: "row", flexWrap: "wrap", rowGap: 8 },
    slot: { width: "33.3333%", paddingHorizontal: 4 },
    tile: {
      height: 60,
      borderRadius: radii.button,
      backgroundColor: colors.segmentBg,
      overflow: "hidden",
      alignItems: "center",
      justifyContent: "center",
      gap: 2,
    },
    tileActive: { backgroundColor: colors.primarySoft },
    tileMonth: { fontFamily: fontFamily.semibold, fontSize: 14, color: colors.textMuted },
    tileText: { color: colors.text },
    tileAmount: { fontFamily: fontFamily.regular, fontSize: 12, color: colors.textMuted },
    tileAccent: { color: colors.primary },
    onGradient: { color: colors.onPrimary },
  });
