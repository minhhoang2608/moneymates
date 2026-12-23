import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";

import { GradientFill } from "@/components/GradientButton";
import { PressableScale } from "@/components/PressableScale";
import { durations } from "@/lib/motion";
import { useTheme } from "@/theme/ThemeProvider";

const TRACK_W = 48;
const TRACK_H = 28;
const KNOB = 22;
const INSET = 3;
const TRAVEL = TRACK_W - KNOB - INSET * 2;

/** Design pill switch: 48×28 track, white 22 px knob, brand gradient when on and `switchOff` when off. */
export function PillSwitch({
  value,
  onValueChange,
  disabled = false,
  testID,
  accessibilityLabel,
}: {
  value: boolean;
  onValueChange: (value: boolean) => void;
  disabled?: boolean;
  testID?: string;
  accessibilityLabel?: string;
}) {
  const { colors } = useTheme();
  const x = useSharedValue(value ? TRAVEL : 0);
  useEffect(() => {
    x.set(withTiming(value ? TRAVEL : 0, { duration: durations.fast }));
  }, [value, x]);
  const knobStyle = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));

  return (
    <PressableScale
      testID={testID}
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ checked: value, disabled }}
      disabled={disabled || undefined}
      hitSlop={8}
      onPress={() => onValueChange(!value)}
      style={[
        styles.track,
        { backgroundColor: value ? colors.primary : colors.switchOff },
        disabled && styles.disabled,
      ]}
    >
      {value ? <GradientFill id={`switch-${testID ?? "pill"}`} testID="pill-switch-gradient" /> : null}
      <View style={styles.inner} pointerEvents="none">
        <Animated.View testID="pill-switch-knob" style={[styles.knob, knobStyle]} />
      </View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  track: { width: TRACK_W, height: TRACK_H, borderRadius: TRACK_H / 2, overflow: "hidden", justifyContent: "center" },
  inner: { paddingHorizontal: INSET },
  knob: { width: KNOB, height: KNOB, borderRadius: KNOB / 2, backgroundColor: "#FFFFFF" },
  disabled: { opacity: 0.5 },
});
