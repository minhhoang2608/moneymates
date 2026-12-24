import { useEffect, useRef, useState, type ReactNode } from "react";
import { Modal, Pressable, StyleSheet, View } from "react-native";
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useKeyboardInset } from "@/lib/useKeyboardInset";
import { durations, useReduceMotion } from "@/lib/motion";
import { popupScrim, sheetScrim } from "@/theme/tokens";

export type AnimatedSheetVariant = "sheet" | "popup" | "fullscreen";

const OFFSCREEN = 600;

/**
 * Modal wrapper with enter/exit motion: dimmed backdrop fade plus slide-up (sheet, fullscreen) or
 * fade + scale (popup). The content stays above the soft keyboard. Callbacks are never delayed; the exit
 * animation is purely visual.
 */
export function AnimatedSheet({
  visible,
  onClose,
  variant,
  testID,
  backdropLabel,
  backdropTestID,
  onHidden,
  children,
}: {
  visible: boolean;
  onClose: () => void;
  variant: AnimatedSheetVariant;
  testID?: string;
  backdropLabel?: string;
  backdropTestID?: string;
  /** Fired once, a frame after the Modal has unmounted (safe moment to navigate away). */
  onHidden?: () => void;
  children: ReactNode;
}) {
  const reduceMotion = useReduceMotion();
  const keyboard = useKeyboardInset();
  const { top } = useSafeAreaInsets();
  const instantExit = reduceMotion;
  const [mounted, setMounted] = useState(visible);
  const progress = useSharedValue(visible && reduceMotion ? 1 : 0);

  // Derive mount state during render (no setState in an effect).
  if (visible && !mounted) setMounted(true);
  if (!visible && mounted && instantExit) setMounted(false);
  const closing = !visible && mounted;

  // Tell the caller once the Modal's native views are gone, so it can navigate without racing them.
  const wasMounted = useRef(mounted);
  const hiddenCb = useRef(onHidden);
  useEffect(() => {
    hiddenCb.current = onHidden;
  });
  useEffect(() => {
    if (wasMounted.current && !mounted && hiddenCb.current) {
      const id = requestAnimationFrame(() => hiddenCb.current?.());
      wasMounted.current = mounted;
      return () => cancelAnimationFrame(id);
    }
    wasMounted.current = mounted;
  }, [mounted]);

  useEffect(() => {
    if (visible) {
      progress.value = reduceMotion ? 1 : withTiming(1, { duration: durations.base });
    } else if (instantExit) {
      progress.value = 0;
    } else {
      progress.value = withTiming(0, { duration: durations.base }, (finished) => {
        if (finished) runOnJS(setMounted)(false);
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const backdropStyle = useAnimatedStyle(() => ({ opacity: progress.value }));
  const contentStyle = useAnimatedStyle(() => {
    const p = progress.value;
    if (variant === "popup") return { opacity: p, transform: [{ scale: 0.95 + 0.05 * p }] };
    return { transform: [{ translateY: (1 - p) * OFFSCREEN }] };
  });

  if (!visible && !mounted) return null;
  if (!visible && instantExit) return null;
  const fullscreen = variant === "fullscreen";
  const popup = variant === "popup";
  return (
    <Modal
      visible
      transparent={!fullscreen}
      animationType="none"
      onRequestClose={onClose}
      statusBarTranslucent={!fullscreen}
      navigationBarTranslucent={!fullscreen}
    >
      {fullscreen ? null : (
        <Animated.View
          testID={testID ? `${testID}-backdrop` : undefined}
          style={[StyleSheet.absoluteFill, { backgroundColor: popup ? popupScrim : sheetScrim }, backdropStyle]}
        >
          {/* bare-pressable-ok: modal backdrop, not a visual button */}
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={onClose}
            testID={backdropTestID}
            accessibilityLabel={backdropLabel}
          />
        </Animated.View>
      )}
      <View
        testID={testID ? `${testID}-layer` : undefined}
        style={[
          styles.layer,
          fullscreen ? null : popup ? styles.popup : styles.sheet,
          keyboard > 0 && { marginBottom: keyboard, paddingTop: fullscreen ? 0 : top },
        ]}
        pointerEvents={closing ? "none" : "box-none"}
      >
        <Animated.View style={[fullscreen ? styles.fill : styles.shrink, contentStyle]} testID={testID}>
          {children}
        </Animated.View>
      </View>
    </Modal>
  );
}

AnimatedSheet.displayName = "AnimatedSheet";

const styles = StyleSheet.create({
  layer: { flex: 1 },
  sheet: { justifyContent: "flex-end" },
  popup: { justifyContent: "center", padding: 20 },
  fill: { flex: 1 },
  // With the keyboard open a tall sheet gets shorter instead of growing past the top; its own body scrolls.
  shrink: { flexShrink: 1 },
});
