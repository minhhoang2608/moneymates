import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";

import { durations, useLoopsAllowed, useReduceMotion } from "@/lib/motion";
import { colors } from "@/theme";

const corner = { position: "absolute", width: 44, height: 44, borderColor: colors.accent } as const;

const SWEEP_MS = 1600;
const LINE_TOP = 16;
const LINE_BOTTOM_GAP = 18;
const DEFAULT_SIZE = 280;
const FLASH_PEAK = 0.35;
const FLASH_FADE_MS = 250 - durations.press; // flash totals 250 ms

type Props = {
  detected?: boolean;
  width?: number;
  height?: number;
  /** False shows only the corners, without the scan line. */
  line?: boolean;
};

export function ScanFrame({ detected = false, width = DEFAULT_SIZE, height = DEFAULT_SIZE, line = true }: Props) {
  const lineBottom = height - LINE_BOTTOM_GAP;
  const lineCenter = height / 2 - 8;
  const reduceMotion = useReduceMotion();
  const appActive = useLoopsAllowed();
  const animating = !reduceMotion && !detected && line && appActive;
  const lineY = useSharedValue(lineCenter);
  const flash = useSharedValue(0);

  useEffect(() => {
    if (animating) {
      lineY.set(LINE_TOP);
      lineY.set(withRepeat(withTiming(lineBottom, { duration: SWEEP_MS, easing: Easing.linear }), -1, true));
    } else {
      cancelAnimation(lineY);
      if (reduceMotion) lineY.set(lineCenter);
    }
    return () => cancelAnimation(lineY);
  }, [animating, reduceMotion, lineY, lineBottom, lineCenter]);

  useEffect(() => {
    if (!detected) return;
    if (reduceMotion) {
      flash.set(FLASH_PEAK);
    } else {
      flash.set(
        withSequence(withTiming(FLASH_PEAK, { duration: durations.press }), withTiming(0, { duration: FLASH_FADE_MS })),
      );
    }
  }, [detected, reduceMotion, flash]);

  const lineStyle = useAnimatedStyle(() => ({ transform: [{ translateY: lineY.value }] }));
  const flashStyle = useAnimatedStyle(() => ({ opacity: flash.value }));

  return (
    <View style={{ width, height }} pointerEvents="none" testID="scan-frame">
      <View
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
        testID={animating ? "scan-frame-animated" : "scan-frame-static"}
      >
        {detected ? <Animated.View testID="scan-flash" style={[styles.flash, flashStyle]} /> : null}
        <View style={[corner, styles.tl]} />
        <View style={[corner, styles.tr]} />
        <View style={[corner, styles.bl]} />
        <View style={[corner, styles.br]} />
        {line ? <Animated.View testID="scan-line" style={[styles.line, lineStyle]} /> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flash: { ...(StyleSheet.absoluteFill as object), borderRadius: 16, backgroundColor: colors.accent },
  tl: { left: 0, top: 0, borderLeftWidth: 4, borderTopWidth: 4, borderTopLeftRadius: 16 },
  tr: { right: 0, top: 0, borderRightWidth: 4, borderTopWidth: 4, borderTopRightRadius: 16 },
  bl: { left: 0, bottom: 0, borderLeftWidth: 4, borderBottomWidth: 4, borderBottomLeftRadius: 16 },
  br: { right: 0, bottom: 0, borderRightWidth: 4, borderBottomWidth: 4, borderBottomRightRadius: 16 },
  line: {
    position: "absolute",
    left: 24,
    right: 24,
    top: 0,
    height: 2,
    backgroundColor: colors.accent,
  },
});
