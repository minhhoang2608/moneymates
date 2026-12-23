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
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from "react-native-svg";

import { brand } from "@/theme/tokens";

/**
 * The Mate robot (docs/design/screens/Logo.dc.html, 32 x 32 viewBox). It blinks and bobs on the UI
 * thread, but only while `active`; otherwise the loops are cancelled and it rests in its still pose.
 */
export function MateRobot({
  size,
  tone = "gradient",
  active,
  testID,
}: {
  size: number;
  tone?: "gradient" | "white";
  active: boolean;
  testID?: string;
}) {
  const bob = useSharedValue(0);
  const blink = useSharedValue(1);

  useEffect(() => {
    if (active) {
      bob.value = withRepeat(
        withSequence(
          withTiming(-size * 0.125, { duration: 1500, easing: Easing.inOut(Easing.quad) }),
          withTiming(0, { duration: 1500, easing: Easing.inOut(Easing.quad) }),
        ),
        -1,
      );
      blink.value = withRepeat(
        withSequence(withDelay(3700, withTiming(0.1, { duration: 120 })), withTiming(1, { duration: 120 })),
        -1,
      );
    } else {
      cancelAnimation(bob);
      cancelAnimation(blink);
      bob.value = 0;
      blink.value = 1;
    }
    return () => {
      cancelAnimation(bob);
      cancelAnimation(blink);
    };
  }, [active, size, bob, blink]);

  const bobStyle = useAnimatedStyle(() => ({ transform: [{ translateY: bob.value }] }));
  const eyeStyle = useAnimatedStyle(() => ({ transform: [{ scaleY: blink.value }] }));

  const k = size / 32;
  const body = tone === "white" ? "#FFFFFF" : "url(#mateBody)";
  const eye = { width: 3.8 * k, height: 3.8 * k, borderRadius: 1.9 * k, backgroundColor: brand.mateMint };
  return (
    <Animated.View testID={testID} style={[{ width: size, height: size }, bobStyle]}>
      <Svg width={size} height={size} viewBox="0 0 32 32" fill="none">
        <Defs>
          <LinearGradient id="mateBody" gradientUnits="userSpaceOnUse" x1="4" y1="6" x2="28" y2="28">
            <Stop stopColor={brand.mateGradient.from} />
            <Stop offset="1" stopColor={brand.mateGradient.to} />
          </LinearGradient>
        </Defs>
        <Rect x="14.9" y="4" width="2.2" height="5" fill={body} />
        <Circle cx="16" cy="3.6" r="2.6" fill={brand.mateAntenna} />
        <Rect x="1.5" y="14" width="4" height="8" rx="2" fill={body} />
        <Rect x="26.5" y="14" width="4" height="8" rx="2" fill={body} />
        <Rect x="4.5" y="8" width="23" height="20" rx="7" fill={body} />
        <Rect x="7.5" y="11.5" width="17" height="13" rx="5" fill={brand.mateFace} />
        <Path d="M13 20.6c1.8 1.5 4.2 1.5 6 0" stroke={brand.mateMint} strokeWidth="1.7" strokeLinecap="round" />
      </Svg>
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Animated.View style={[eye, { position: "absolute", left: 10.6 * k, top: 14.6 * k }, eyeStyle]} />
        <Animated.View style={[eye, { position: "absolute", left: 17.6 * k, top: 14.6 * k }, eyeStyle]} />
      </View>
    </Animated.View>
  );
}
