import { useState, type ReactNode } from "react";
import {
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";

import { PressableScale } from "@/components/PressableScale";
import { fontFamily, fontSize } from "@/theme";
import { brand } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";

type Gradient = { from: string; to: string };

/**
 * Absolute-fill 135° gradient background (brand gradient by default).
 * The Svg sits in an absolutely positioned host with no padding: a percentage size on an absolute Svg resolves
 * against the parent's content box, which would leave the parent's padding uncovered.
 */
export function GradientFill({
  gradient = brand.gradient,
  id = "grad",
  testID = "gradient-fill",
}: {
  gradient?: Gradient;
  id?: string;
  testID?: string;
}) {
  // Android resolves "100%" once at the first native layout, so a host that grows later (Mate header gets its group
  // card after mount) would keep the short first size. Measure the host and hand the Svg numeric sizes instead.
  const [size, setSize] = useState({ width: 0, height: 0 });
  const onLayout = (e: LayoutChangeEvent) => {
    const width = Math.round(e.nativeEvent.layout.width);
    const height = Math.round(e.nativeEvent.layout.height);
    setSize((prev) => (prev.width === width && prev.height === height ? prev : { width, height }));
  };
  const measured = size.width > 0 && size.height > 0;
  const w = measured ? size.width : "100%";
  const h = measured ? size.height : "100%";
  return (
    <View testID={testID} style={StyleSheet.absoluteFill} pointerEvents="none" onLayout={onLayout}>
      <Svg width={w} height={h} preserveAspectRatio="none">
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={gradient.from} />
            <Stop offset="1" stopColor={gradient.to} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width={w} height={h} fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}

/** Primary button: 52 px high, radius 14, brand gradient with white text in both themes. Solid `neutral` when disabled. */
export function GradientButton({
  label,
  onPress,
  testID,
  style,
  textStyle,
  disabled = false,
  inactive = false,
  icon,
  children,
}: {
  label: string;
  onPress: () => void;
  testID?: string;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  disabled?: boolean;
  /** Looks disabled but still takes the tap, so a form can point at the field that is missing. */
  inactive?: boolean;
  /** Shown before the label. */
  icon?: ReactNode;
  children?: ReactNode;
}) {
  const { colors } = useTheme();
  const off = disabled || inactive;
  return (
    <PressableScale
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: off }}
      // Pressable copies a boolean `disabled` over the accessibility state, which would hide `inactive`.
      disabled={disabled || undefined}
      onPress={onPress}
      style={[styles.btn, off && { backgroundColor: colors.neutral }, style]}
    >
      {off ? null : <GradientFill />}
      <View style={styles.content}>
        {icon}
        <Text style={[styles.text, { color: colors.onPrimary }, textStyle]}>{label}</Text>
        {children}
      </View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  btn: { height: 52, borderRadius: 14, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  content: { flexDirection: "row", alignItems: "center", gap: 8 },
  text: { fontFamily: fontFamily.semibold, fontSize: fontSize.row, flexShrink: 1, textAlign: "center" },
});
