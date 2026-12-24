import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";

import { durations, useLoopsAllowed } from "@/lib/motion";

export const BAR_HEIGHTS = [14, 26, 40, 30, 48, 34, 44, 22, 32, 16];
const BAR_COLORS = ["#FFD9AE", "#8CF0D2", "#FFFFFF", "#FFC9DA"];
const BASE_HEIGHT = 48;
const HALF_CYCLE_MS = 450;
const DELAY_STEP_MS = 90;
const MIN_SCALE = 0.35;

type Props = {
  /** True while the recognizer is listening. */
  active: boolean;
  /** Latest input level 0..1; null when the recognizer has no level meter (steady wave). */
  level: number | null;
  /** Height of the tallest bar. */
  height?: number;
  reduceMotion: boolean;
};

/** The listening wave of the design (`wave .9s ease-in-out infinite`, a delay per bar), shared by Voice and Mate. */
export function VoiceBars({ active, level, height = BASE_HEIGHT, reduceMotion }: Props) {
  return (
    <View style={[styles.row, { height }]} accessibilityElementsHidden testID="voice-bars">
      {BAR_HEIGHTS.map((h, i) => (
        <Bar
          key={i}
          index={i}
          height={active ? (h * height) / BASE_HEIGHT : 6}
          color={BAR_COLORS[i % BAR_COLORS.length]!}
          active={active}
          level={level}
          reduceMotion={reduceMotion}
        />
      ))}
    </View>
  );
}

function Bar({
  index,
  height,
  color,
  active,
  level,
  reduceMotion,
}: {
  index: number;
  height: number;
  color: string;
  active: boolean;
  level: number | null;
  reduceMotion: boolean;
}) {
  const scale = useSharedValue(1);
  const animate = useLoopsAllowed() && active && !reduceMotion;
  const metered = level !== null;

  useEffect(() => {
    if (!animate) {
      cancelAnimation(scale);
      scale.set(1);
    } else if (!metered) {
      const ease = Easing.inOut(Easing.ease);
      scale.set(
        withDelay(
          index * DELAY_STEP_MS,
          withRepeat(
            withSequence(
              withTiming(MIN_SCALE, { duration: HALF_CYCLE_MS, easing: ease }),
              withTiming(1, { duration: HALF_CYCLE_MS, easing: ease }),
            ),
            -1,
          ),
        ),
      );
    }
    return () => cancelAnimation(scale);
  }, [animate, metered, index, scale]);

  useEffect(() => {
    if (!animate || level === null) return;
    const weight = (BAR_HEIGHTS[index]! / BASE_HEIGHT) * 0.5 + 0.5;
    scale.set(withTiming(MIN_SCALE + level * (1 - MIN_SCALE) * weight, { duration: durations.fast }));
  }, [animate, level, index, scale]);

  const animated = useAnimatedStyle(() => ({ transform: [{ scaleY: scale.value }] }));

  return (
    <Animated.View testID={`voice-bar-${index}`} style={[styles.bar, { height, backgroundColor: color }, animated]} />
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 7 },
  bar: { width: 6, borderRadius: 3 },
});
