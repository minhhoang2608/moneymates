import { useLayoutEffect, useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Gesture, GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";

import { PaymentAppRow, ROW_HEIGHT } from "@/components/settings/PaymentAppRow";
import { vi } from "@/i18n/vi";
import { dragLift, dragShadow, durations, useReduceMotion } from "@/lib/motion";
import type { PayApp } from "@/lib/payConfirm/apps";
import { clampDrag, moveItem, rowShift, targetIndex } from "@/lib/preferences/reorder";
import type { Theme } from "@/theme/ThemeProvider";
import { useTheme } from "@/theme/ThemeProvider";
import { useThemedStyles } from "@/theme/useThemedStyles";

type Props = {
  apps: PayApp[];
  onReorder: (ids: string[]) => void;
  onToggle: (id: string, on: boolean) => void;
};

const IDLE = -1;

function DraggableRow({
  app,
  index,
  count,
  activeIndex,
  dragY,
  reduceMotion,
  onMove,
  onToggle,
}: {
  app: PayApp;
  index: number;
  count: number;
  /** Index of the row being dragged (-1 = none); shared by all rows. */
  activeIndex: SharedValue<number>;
  /** Clamped finger offset of the dragged row in px. */
  dragY: SharedValue<number>;
  reduceMotion: boolean;
  onMove: (from: number, to: number) => void;
  onToggle: (id: string, on: boolean) => void;
}) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const surface = colors.surface;

  const pan = useMemo(
    () =>
      Gesture.Pan()
        .withTestId(`payment-app-pan-${app.id}`)
        .minDistance(0)
        .shouldCancelWhenOutside(false)
        .onBegin(() => {
          "worklet";
          dragY.set(0);
          activeIndex.set(index);
        })
        .onUpdate((e) => {
          "worklet";
          dragY.set(clampDrag(index, e.translationY, ROW_HEIGHT, count));
        })
        .onFinalize((_e, success) => {
          "worklet";
          if (activeIndex.get() !== index) return;
          const to = targetIndex(index, dragY.get(), ROW_HEIGHT, count);
          if (!success || to === index) {
            activeIndex.set(IDLE);
            dragY.set(0);
            return;
          }
          const settle = (to - index) * ROW_HEIGHT;
          if (reduceMotion) {
            dragY.set(settle);
            runOnJS(onMove)(index, to);
          } else {
            dragY.set(
              withTiming(settle, { duration: durations.base }, (finished) => {
                if (finished) runOnJS(onMove)(index, to);
              }),
            );
          }
        }),
    [app.id, index, count, activeIndex, dragY, reduceMotion, onMove],
  );

  const animatedStyle = useAnimatedStyle(() => {
    const active = activeIndex.get();
    if (active === IDLE)
      return { zIndex: 0, elevation: 0, shadowOpacity: 0, transform: [{ translateY: 0 }, { scale: 1 }] };
    if (active === index) {
      return {
        zIndex: 10,
        elevation: dragShadow.elevation,
        backgroundColor: surface,
        shadowColor: "#111827",
        shadowOffset: { width: 0, height: dragShadow.offsetY },
        shadowOpacity: dragShadow.opacity,
        shadowRadius: dragShadow.radius,
        transform: [{ translateY: dragY.get() }, { scale: dragLift }],
      };
    }
    const shift = rowShift(index, active, targetIndex(active, dragY.get(), ROW_HEIGHT, count), ROW_HEIGHT);
    return {
      zIndex: 0,
      elevation: 0,
      shadowOpacity: 0,
      transform: [{ translateY: reduceMotion ? shift : withTiming(shift, { duration: durations.base }) }, { scale: 1 }],
    };
  });

  return (
    <Animated.View
      testID={`payment-app-drag-${app.id}`}
      accessibilityActions={[
        { name: "moveUp", label: vi.paymentApps.moveUp },
        { name: "moveDown", label: vi.paymentApps.moveDown },
      ]}
      onAccessibilityAction={(e) => {
        if (e.nativeEvent.actionName === "moveUp") onMove(index, index - 1);
        if (e.nativeEvent.actionName === "moveDown") onMove(index, index + 1);
      }}
      style={animatedStyle}
    >
      <PaymentAppRow
        app={app}
        on
        last={index === count - 1}
        onToggle={(on) => onToggle(app.id, on)}
        handle={
          <GestureDetector gesture={pan}>
            <View
              testID={`payment-app-handle-${app.id}`}
              accessibilityLabel={vi.paymentApps.drag}
              style={styles.handleBox}
            >
              <Text style={styles.handle}>⋮⋮</Text>
            </View>
          </GestureDetector>
        }
      />
    </Animated.View>
  );
}

export function EnabledAppList({ apps, onReorder, onToggle }: Props) {
  const styles = useThemedStyles(makeStyles);
  const reduceMotion = useReduceMotion();
  const activeIndex = useSharedValue(IDLE);
  const dragY = useSharedValue(0);
  const ids = apps.map((a) => a.id);
  const order = ids.join("|");
  // The new order is rendered: drop the drag offsets in the same frame so rows do not jump back.
  useLayoutEffect(() => {
    activeIndex.set(IDLE);
    dragY.set(0);
  }, [order, activeIndex, dragY]);
  const move = (from: number, to: number) => {
    const next = moveItem(ids, from, to);
    if (next.some((k, i) => k !== ids[i])) onReorder(next);
  };
  return (
    // Own root view: the handle pans must not depend on where the screen is mounted (modals, tests).
    <GestureHandlerRootView>
      <View style={styles.card} testID="payment-apps-enabled-list">
        {apps.map((a, i) => (
          <DraggableRow
            key={a.id}
            app={a}
            index={i}
            count={apps.length}
            activeIndex={activeIndex}
            dragY={dragY}
            reduceMotion={reduceMotion}
            onMove={move}
            onToggle={onToggle}
          />
        ))}
      </View>
    </GestureHandlerRootView>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    card: { backgroundColor: colors.surface, borderRadius: 16, overflow: "hidden", paddingHorizontal: 14 },
    handleBox: { width: 14, height: 44, alignItems: "center", justifyContent: "center", marginRight: -4 },
    handle: { color: colors.neutral, fontSize: 16 },
  });
