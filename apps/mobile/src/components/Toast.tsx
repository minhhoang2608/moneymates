import { useEffect } from "react";
import Animated from "react-native-reanimated";
import { StyleSheet, Text, View } from "react-native";

import { PressableScale } from "@/components/PressableScale";

import { isE2E } from "@/e2e/isE2E";
import { toastMotionProps, useReduceMotion } from "@/lib/motion";
import { useToast } from "@/stores/toast";
import { fontFamily, fontSize, radii } from "@/theme";
import type { Theme } from "@/theme/ThemeProvider";
import { darkColors } from "@/theme/tokens";
import { useThemedStyles } from "@/theme/useThemedStyles";

export const TOAST_MS = 3000;
/** Longer in E2E so Maestro (which waits for the screen to settle before polling) can still see it. */
export const E2E_TOAST_MS = 10000;

export function toastDuration(): number {
  return isE2E() ? E2E_TOAST_MS : TOAST_MS;
}

/** A small in-app toast driven by the toast store. Mount once in the root layout. */
export function Toast() {
  const text = useToast((s) => s.text);
  const action = useToast((s) => s.action);
  const motion = toastMotionProps(useReduceMotion());
  const styles = useThemedStyles(makeStyles);

  useEffect(() => {
    if (!text) return;
    const t = setTimeout(() => useToast.getState().hide(), toastDuration());
    return () => clearTimeout(t);
  }, [text]);

  if (!text) return null;
  return (
    <View style={wrapStyle.wrap} pointerEvents={action ? "box-none" : "none"}>
      <Animated.View
        {...motion}
        style={styles.bar}
        testID="app-toast"
        accessible
        accessibilityRole="alert"
        accessibilityLiveRegion="polite"
      >
        <Text style={styles.text}>{text}</Text>
        {action ? (
          <PressableScale
            testID="app-toast-action"
            accessibilityRole="button"
            hitSlop={8}
            onPress={() => {
              useToast.getState().hide();
              action.onPress();
            }}
          >
            <Text style={styles.action}>{action.label}</Text>
          </PressableScale>
        ) : null}
      </Animated.View>
    </View>
  );
}

/** Toast: dark ink bar on the light theme, surface bar on the dark theme; the mint action reads on both. */
const makeStyles = ({ scheme, colors }: Theme) => {
  const dark = scheme === "dark";
  return StyleSheet.create({
    bar: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      backgroundColor: dark ? colors.surface : colors.text,
      borderWidth: dark ? 1 : 0,
      borderColor: colors.border,
      borderRadius: radii.button,
      paddingHorizontal: 16,
      paddingVertical: 12,
    },
    text: {
      flex: 1,
      fontFamily: fontFamily.medium,
      fontSize: fontSize.secondary,
      color: dark ? colors.text : colors.onPrimary,
    },
    action: {
      fontFamily: fontFamily.semibold,
      fontSize: fontSize.secondary,
      color: darkColors.primary,
    },
  });
};

const wrapStyle = StyleSheet.create({ wrap: { position: "absolute", left: 16, right: 16, bottom: 96 } });
