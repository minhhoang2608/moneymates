import type { ReactNode } from "react";
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";

import { PressableScale } from "@/components/PressableScale";
import { fontFamily, fontSize } from "@/theme";
import { brand } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";

type Gradient = { from: string; to: string };

/** Absolute-fill 135° gradient background (brand gradient by default). */
export function GradientFill({ gradient = brand.gradient, id = "grad" }: { gradient?: Gradient; id?: string }) {
  return (
    <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" preserveAspectRatio="none" pointerEvents="none">
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={gradient.from} />
          <Stop offset="1" stopColor={gradient.to} />
        </LinearGradient>
      </Defs>
      <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${id})`} />
    </Svg>
  );
}

/** Primary button: 52 px high, radius 14, brand gradient with white text in both themes. Solid `neutral` when disabled. */
export function GradientButton({
  label,
  onPress,
  testID,
  style,
  disabled = false,
  icon,
  children,
}: {
  label: string;
  onPress: () => void;
  testID?: string;
  style?: StyleProp<ViewStyle>;
  disabled?: boolean;
  /** Shown before the label. */
  icon?: ReactNode;
  children?: ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <PressableScale
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.btn, disabled && { backgroundColor: colors.neutral }, style]}
    >
      {disabled ? null : <GradientFill />}
      <View style={styles.content}>
        {icon}
        <Text style={[styles.text, { color: colors.onPrimary }]}>{label}</Text>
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
