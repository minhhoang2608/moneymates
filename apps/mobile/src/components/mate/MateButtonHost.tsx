import { usePathname } from "expo-router";
import { AppState } from "react-native";
import { StyleSheet } from "react-native";
import { useEffect, useState } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { PressableScale } from "@/components/PressableScale";
import { vi } from "@/i18n/vi";
import { useKeyboardVisible } from "@/lib/useKeyboardVisible";
import { useReduceMotion } from "@/lib/motion";
import { useMate } from "@/stores/mate";
import { useMateFooterOffset } from "@/stores/mateLayout";
import { layout } from "@/theme";
import { useTheme } from "@/theme/ThemeProvider";

import { MATE_BUTTON_SIZE } from "./constants";
import { MateRobot } from "./MateRobot";
import { shouldShowMateButton } from "./mateVisibility";

/** Mounted once in the root layout: the round Mate button above the bottom bar. */
export function MateButtonHost() {
  const pathname = usePathname();
  const keyboardOpen = useKeyboardVisible();
  const reduceMotion = useReduceMotion();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const open = useMate((s) => s.open);
  const openMate = useMate((s) => s.openMate);
  const footer = useMateFooterOffset((s) => s.offset);
  const [appActive, setAppActive] = useState(AppState.currentState === "active");
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => setAppActive(s === "active"));
    return () => sub.remove();
  }, []);

  if (!shouldShowMateButton(pathname, keyboardOpen)) return null;
  const bottom = (footer > 0 ? footer : layout.tabBarHeight) + insets.bottom + 16;
  return (
    <PressableScale
      testID="mate-button"
      accessibilityRole="button"
      accessibilityLabel={vi.mate.button}
      onPress={openMate}
      style={[styles.button, { bottom, backgroundColor: colors.surface, shadowColor: "#000" }]}
    >
      <MateRobot size={38} active={appActive && !open && !reduceMotion} />
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  button: {
    position: "absolute",
    right: 20,
    width: MATE_BUTTON_SIZE,
    height: MATE_BUTTON_SIZE,
    borderRadius: MATE_BUTTON_SIZE / 2,
    alignItems: "center",
    justifyContent: "center",
    elevation: 6,
    shadowOpacity: 0.18,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
  },
});
