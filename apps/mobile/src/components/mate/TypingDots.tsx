import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";

import { useLoopsAllowed } from "@/lib/motion";
import { useTheme } from "@/theme/ThemeProvider";

function Dot({ index, animate, color }: { index: number; animate: boolean; color: string }) {
  const y = useSharedValue(0);
  useEffect(() => {
    if (animate) {
      y.set(
        withRepeat(
          withDelay(index * 130, withSequence(withTiming(-5, { duration: 400 }), withTiming(0, { duration: 400 }))),
          -1,
        ),
      );
    }
    return () => cancelAnimation(y);
  }, [animate, index, y]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  return <Animated.View style={[styles.dot, { backgroundColor: color }, style]} />;
}

/** Three dots shown while Mate is processing. They stay still with reduce motion and in the background. */
export function TypingDots({ reduceMotion }: { reduceMotion: boolean }) {
  const { colors } = useTheme();
  const appActive = useLoopsAllowed();
  return (
    <View testID="mate-typing" style={styles.row}>
      {[0, 1, 2].map((i) => (
        <Dot key={i} index={i} animate={!reduceMotion && appActive} color={colors.textMuted} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: 5, height: 20, alignItems: "center" },
  dot: { width: 8, height: 8, borderRadius: 4 },
});
