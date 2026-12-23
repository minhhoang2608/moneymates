import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from "react-native-svg";

import { MATE_IDLE_MS, useLoopsAllowed } from "@/lib/motion";
import { brand } from "@/theme/tokens";

type Props = {
  size: number;
  /** Body fill: the brand gradient (default) or white on the gradient header. */
  variant?: "gradient" | "white";
  /**
   * Blink and bob (one short burst every few seconds) only while true, in the foreground, on a focused screen.
   * Otherwise the timer is cleared and the robot rests.
   */
  active: boolean;
  testID?: string;
};

/** The Mate robot from the logo (32x32 viewBox). Eyes blink and the body bobs on the UI thread. */
export function MateRobot({ size, variant = "gradient", active, testID }: Props) {
  const loopsAllowed = useLoopsAllowed();
  const running = active && loopsAllowed;
  const bob = useSharedValue(0);
  const blink = useSharedValue(1);
  useEffect(() => {
    if (!running) return;
    // One short bob and one blink every MATE_IDLE_MS. Between bursts nothing animates, so nothing is drawn.
    const burst = () => {
      bob.set(
        withSequence(
          withTiming(-3, { duration: 450, easing: Easing.inOut(Easing.linear) }),
          withTiming(0, { duration: 450, easing: Easing.inOut(Easing.linear) }),
        ),
      );
      blink.set(withSequence(withTiming(0.1, { duration: 80 }), withTiming(1, { duration: 120 })));
    };
    const id = setInterval(burst, MATE_IDLE_MS);
    return () => {
      clearInterval(id);
      cancelAnimation(bob);
      cancelAnimation(blink);
      bob.set(0);
      blink.set(1);
    };
  }, [running, bob, blink]);

  const bobStyle = useAnimatedStyle(() => ({ transform: [{ translateY: bob.value }] }));
  const blinkStyle = useAnimatedStyle(() => ({ transform: [{ scaleY: blink.value }] }));
  const k = size / 32;
  const body = variant === "white" ? "#FFFFFF" : "url(#mateBody)";
  const eye = (cx: number) => (
    <Animated.View
      key={cx}
      style={[
        styles.eye,
        { left: (cx - 1.9) * k, top: (16.5 - 1.9) * k, width: 3.8 * k, height: 3.8 * k, borderRadius: 1.9 * k },
        blinkStyle,
      ]}
    />
  );
  return (
    <Animated.View testID={testID} style={[{ width: size, height: size }, bobStyle]}>
      <Svg width={size} height={size} viewBox="0 0 32 32">
        <Defs>
          <LinearGradient id="mateBody" gradientUnits="userSpaceOnUse" x1="4" y1="6" x2="28" y2="28">
            <Stop offset="0" stopColor={brand.mateGradient.from} />
            <Stop offset="1" stopColor={brand.mateGradient.to} />
          </LinearGradient>
        </Defs>
        <Rect x="14.9" y="4" width="2.2" height="5" fill={body} />
        <Circle cx="16" cy="3.6" r="2.6" fill={brand.mateAntenna} />
        <Rect x="1.5" y="14" width="4" height="8" rx="2" fill={body} />
        <Rect x="26.5" y="14" width="4" height="8" rx="2" fill={body} />
        <Rect x="4.5" y="8" width="23" height="20" rx="7" fill={body} />
        <Rect x="7.5" y="11.5" width="17" height="13" rx="5" fill={brand.mateFace} />
        <Path
          d="M13 20.6c1.8 1.5 4.2 1.5 6 0"
          stroke={brand.mateMint}
          strokeWidth="1.7"
          strokeLinecap="round"
          fill="none"
        />
      </Svg>
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        {eye(12.5)}
        {eye(19.5)}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  eye: { position: "absolute", backgroundColor: brand.mateMint },
});
