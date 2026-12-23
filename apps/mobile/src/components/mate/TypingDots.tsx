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

import { vi } from "@/i18n/vi";
import { useReduceMotion } from "@/lib/motion";
import { useTheme } from "@/theme/ThemeProvider";

function Dot({ delay, animate, color }: { delay: number; animate: boolean; color: string }) {
  const y = useSharedValue(0);
  useEffect(() => {
    if (animate) {
      y.value = withDelay(
        delay,
        withRepeat(withSequence(withTiming(-5, { duration: 400 }), withTiming(0, { duration: 400 })), -1),
      );
    }
    return () => cancelAnimation(y);
  }, [animate, delay, y]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  return <Animated.View style={[styles.dot, { backgroundColor: color }, style]} />;
}

/** Three dots while Mate is working. They only jump when motion is allowed. */
export function TypingDots() {
  const { colors } = useTheme();
  const reduce = useReduceMotion();
  return (
    <View testID="mate-typing" accessibilityLabel={vi.mate.typing} style={styles.row}>
      {[0, 150, 300].map((d) => (
        <Dot key={d} delay={d} animate={!reduce} color={colors.textMuted} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: 5, paddingVertical: 8, paddingHorizontal: 4, alignItems: "center" },
  dot: { width: 8, height: 8, borderRadius: 4 },
});
