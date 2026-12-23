import { usePathname } from "expo-router";
import { AppState, StyleSheet, View } from "react-native";
import { useEffect, useState } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { PressableScale } from "../PressableScale";
import { vi } from "@/i18n/vi";
import { useKeyboardVisible } from "@/lib/useKeyboardVisible";
import { useReduceMotion } from "@/lib/motion";
import { useMate } from "@/stores/mate";
import { useMateLayout } from "@/stores/mateLayout";
import { layout } from "@/theme";
import { useTheme } from "@/theme/ThemeProvider";

import { shouldShowBottomBar } from "../bottomBarVisibility";
import { MateRobot } from "./MateRobot";
import { shouldShowMateButton } from "./mateVisibility";

export const MATE_BUTTON_CLEARANCE = layout.mateClearance;

/** The round Mate button, mounted once under the root stack. It sits above the bottom bar, and above the page footer when there is one. */
export function MateButtonHost() {
  const pathname = usePathname();
  const keyboardOpen = useKeyboardVisible();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  const { colors } = useTheme();
  const open = useMate((s) => s.open);
  const openPopup = useMate((s) => s.openPopup);
  const footer = useMateLayout((s) => s.footerOffset);
  const plusMenuOpen = useMateLayout((s) => s.plusMenuOpen);
  const [appActive, setAppActive] = useState(
    AppState.currentState !== "background" && AppState.currentState !== "inactive",
  );
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => setAppActive(s === "active"));
    return () => sub.remove();
  }, []);

  if (plusMenuOpen || !shouldShowMateButton(pathname, keyboardOpen)) return null;
  // The bar is in the layout flow with a fixed height, so a page footer ends where the bar starts: the heights add up.
  const barHeight = shouldShowBottomBar(pathname, keyboardOpen) ? layout.tabBarHeight : insets.bottom;
  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      <PressableScale
        testID="mate-button"
        accessibilityRole="button"
        accessibilityLabel={vi.mate.open}
        onPress={openPopup}
        style={[styles.button, { backgroundColor: colors.surface, bottom: barHeight + footer + layout.mateGap }]}
      >
        <MateRobot size={40} active={!open && appActive && !reduceMotion} />
      </PressableScale>
    </View>
  );
}

const styles = StyleSheet.create({
  button: {
    position: "absolute",
    right: 20,
    width: layout.mateButtonSize,
    height: layout.mateButtonSize,
    borderRadius: layout.mateButtonSize / 2,
    alignItems: "center",
    justifyContent: "center",
    elevation: 6,
    shadowOpacity: 0.18,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
  },
});
