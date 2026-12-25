import { useEffect } from "react";
import { StyleSheet, Text } from "react-native";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from "react-native-reanimated";
import Svg, { Circle, ClipPath, Defs, LinearGradient, Rect, Stop, Text as SvgText } from "react-native-svg";

import { useReduceMotion } from "@/lib/motion";

import {
  COIN_MS,
  COIN_OFFSET,
  FADE_OUT_MS,
  MEET_DELAY_MS,
  MEET_MS,
  RISE_DELAY_MS,
  RISE_MS,
  TOTAL_MS,
} from "./splashTiming";
import { SPLASH_BACKGROUND, SPLASH_GRADIENT_FROM, SPLASH_GRADIENT_TO } from "./splashColors";

const SIZE = 200;
/** Above the bottom bar (zIndex 1, elevation 8) and the Mate button (elevation 6). */
export const SPLASH_Z = 1000;
const coinEase = Easing.bezier(0.2, 0.9, 0.3, 1.2);

type Props = {
  /** Called once the overlay has faded out and can be unmounted. */
  onDone: () => void;
  /** Called on the first layout, to hide the native splash. */
  onReady?: () => void;
};

/**
 * Full-screen animated splash. It is an overlay on top of the app, never a gate: Home mounts and
 * fetches underneath while the coins meet. Same colours in light and dark theme.
 */
export function AnimatedSplash({ onDone, onReady }: Props) {
  const reduceMotion = useReduceMotion();
  const left = useSharedValue(reduceMotion ? 0 : -COIN_OFFSET);
  const right = useSharedValue(reduceMotion ? 0 : COIN_OFFSET);
  const meet = useSharedValue(reduceMotion ? 1 : 0);
  const rise = useSharedValue(reduceMotion ? 1 : 0);
  const fade = useSharedValue(1);

  useEffect(() => {
    if (reduceMotion) {
      onDone();
      return;
    }
    left.value = withTiming(0, { duration: COIN_MS, easing: coinEase });
    right.value = withTiming(0, { duration: COIN_MS, easing: coinEase });
    meet.value = withDelay(MEET_DELAY_MS, withTiming(1, { duration: MEET_MS }));
    rise.value = withDelay(RISE_DELAY_MS, withTiming(1, { duration: RISE_MS }));
    const fadeTimer = setTimeout(() => {
      fade.value = withTiming(0, { duration: FADE_OUT_MS });
    }, TOTAL_MS);
    const doneTimer = setTimeout(onDone, TOTAL_MS + FADE_OUT_MS);
    return () => {
      clearTimeout(fadeTimer);
      clearTimeout(doneTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduceMotion]);

  const leftStyle = useAnimatedStyle(() => ({ transform: [{ translateX: left.value }] }));
  const rightStyle = useAnimatedStyle(() => ({ transform: [{ translateX: right.value }] }));
  const meetStyle = useAnimatedStyle(() => ({ opacity: meet.value }));
  const riseStyle = useAnimatedStyle(() => ({
    opacity: rise.value,
    transform: [{ translateY: (1 - rise.value) * 14 }],
  }));
  const rootStyle = useAnimatedStyle(() => ({ opacity: fade.value }));

  return (
    <Animated.View
      testID="animated-splash"
      pointerEvents="auto"
      onLayout={onReady}
      style={[StyleSheet.absoluteFill, styles.root, rootStyle]}
    >
      <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id="mm-bg" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={SPLASH_GRADIENT_FROM} />
            <Stop offset="1" stopColor={SPLASH_GRADIENT_TO} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#mm-bg)" />
      </Svg>
      <Animated.View style={styles.logo} accessibilityLabel="Logo MoneyMates: hai đồng xu">
        <Animated.View style={[StyleSheet.absoluteFill, leftStyle]}>
          <Svg width={SIZE} height={SIZE} viewBox="0 0 100 100">
            <Circle cx={40} cy={50} r={22} fill="#FFFFFF" />
            <SvgText x={29} y={58.5} textAnchor="middle" fontFamily="Inter_800ExtraBold" fontSize={24} fill="#08705F">
              $
            </SvgText>
          </Svg>
        </Animated.View>
        <Animated.View style={[StyleSheet.absoluteFill, rightStyle]}>
          <Svg width={SIZE} height={SIZE} viewBox="0 0 100 100">
            <Circle cx={60} cy={50} r={22} fill="#8CF0D2" />
          </Svg>
        </Animated.View>
        <Animated.View style={[StyleSheet.absoluteFill, meetStyle]}>
          <Svg width={SIZE} height={SIZE} viewBox="0 0 100 100">
            <Defs>
              <ClipPath id="mm-lc">
                <Circle cx={40} cy={50} r={22} />
              </ClipPath>
            </Defs>
            <Circle cx={60} cy={50} r={22} fill="#10264F" clipPath="url(#mm-lc)" />
          </Svg>
        </Animated.View>
      </Animated.View>
      <Animated.View style={riseStyle}>
        <Text style={styles.wordmark}>MoneyMates</Text>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: {
    zIndex: SPLASH_Z,
    elevation: SPLASH_Z,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    backgroundColor: SPLASH_BACKGROUND,
  },
  logo: { width: SIZE, height: SIZE },
  wordmark: {
    fontFamily: "Inter_800ExtraBold",
    fontSize: 38,
    letterSpacing: -1,
    lineHeight: 42,
    color: "#FFFFFF",
  },
});
