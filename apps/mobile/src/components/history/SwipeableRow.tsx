import { memo, useEffect, useRef, useState, type ReactNode } from "react";
import { Animated, PanResponder, StyleSheet, Text, View } from "react-native";

import { PressableScale } from "@/components/PressableScale";
import { vi } from "@/i18n/vi";
import { fontFamily } from "@/theme";
import type { Theme } from "@/theme/ThemeProvider";
import { useThemedStyles } from "@/theme/useThemedStyles";

const ACTION_WIDTH = 72;
const REVEAL = 144; // two actions of ACTION_WIDTH
const FULL_SWIPE = 200;

/** Where a released swipe ends. Only a full swipe from the closed position asks to delete. */
export function swipeReleaseAction(startOpen: boolean, dx: number): { to: 0 | -144; askDelete: boolean } {
  const pos = (startOpen ? -REVEAL : 0) + dx;
  if (!startOpen && pos < -FULL_SWIPE) return { to: 0, askDelete: true };
  return { to: pos < -REVEAL / 2 ? -144 : 0, askDelete: false };
}

/**
 * Swipe left to reveal "Sửa" and "Xoá" (design: 144px, two actions). A full swipe from the closed position
 * only asks to delete (`onDelete` opens the confirm popup), it never deletes by itself. Tapping an action
 * closes the row. The slide uses the native driver. The actions strip is transparent while the row is closed,
 * so it never shows through the front row while a list fades in (#1051). The buttons stay mounted.
 */
function SwipeableRowBase({
  id,
  onEdit,
  onDelete,
  testIDPrefix = "history",
  children,
}: {
  id: string;
  onEdit?: () => void;
  onDelete: () => void;
  testIDPrefix?: string;
  children: ReactNode;
}) {
  const styles = useThemedStyles(makeStyles);
  // Mutable state lives in a plain object created once, so gesture callbacks can read it.
  const [st] = useState(() => {
    const x = new Animated.Value(0);
    // Closed row (x = 0) hides the actions, any movement shows both at once. Native-driven, no re-render.
    const actionsOpacity = x.interpolate({ inputRange: [-1, 0], outputRange: [1, 0], extrapolate: "clamp" });
    return { x, actionsOpacity, open: false };
  });
  const deleteRef = useRef(onDelete);
  const editRef = useRef(onEdit);
  useEffect(() => {
    deleteRef.current = onDelete;
    editRef.current = onEdit;
  });

  // Handlers only read refs inside gesture callbacks, never during render.
  // eslint-disable-next-line react-hooks/refs
  const [{ pan, doEdit, doDelete }] = useState(() => {
    const snap = (to: number) => {
      st.open = to !== 0;
      Animated.timing(st.x, { toValue: to, duration: 150, useNativeDriver: true }).start();
    };
    const doEdit = () => {
      snap(0);
      editRef.current?.();
    };
    const doDelete = () => {
      snap(0);
      deleteRef.current();
    };
    const pan = PanResponder.create({
      onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dx) > 10 && Math.abs(g.dx) > Math.abs(g.dy),
      onPanResponderMove: (_e, g) => {
        st.x.setValue(Math.min(0, (st.open ? -REVEAL : 0) + g.dx));
      },
      onPanResponderRelease: (_e, g) => {
        const r = swipeReleaseAction(st.open, g.dx);
        snap(r.to);
        if (r.askDelete) deleteRef.current();
      },
      onPanResponderTerminate: () => snap(st.open ? -REVEAL : 0),
    });
    return { pan, doEdit, doDelete };
  });

  const actions = [{ name: "delete", label: vi.expenseDelete.delete }];
  if (onEdit) actions.unshift({ name: "edit", label: vi.expenseDelete.edit });

  return (
    <View
      accessible
      accessibilityActions={actions}
      onAccessibilityAction={(e) => {
        if (e.nativeEvent.actionName === "delete") doDelete();
        if (e.nativeEvent.actionName === "edit") doEdit();
      }}
    >
      <Animated.View testID={`${testIDPrefix}-actions-${id}`} style={[styles.actions, { opacity: st.actionsOpacity }]}>
        {onEdit ? (
          <PressableScale
            testID={`${testIDPrefix}-edit-${id}`}
            accessibilityRole="button"
            accessibilityLabel={vi.expenseDelete.edit}
            onPress={doEdit}
            style={[styles.action, styles.edit]}
          >
            <Text style={styles.editText}>{vi.expenseDelete.edit}</Text>
          </PressableScale>
        ) : (
          <View style={styles.action} />
        )}
        <PressableScale
          testID={`${testIDPrefix}-delete-${id}`}
          accessibilityRole="button"
          accessibilityLabel={vi.expenseDelete.delete}
          onPress={doDelete}
          style={[styles.action, styles.delete]}
        >
          <Text style={styles.deleteText}>{vi.expenseDelete.delete}</Text>
        </PressableScale>
      </Animated.View>
      <Animated.View style={[styles.front, { transform: [{ translateX: st.x }] }]} {...pan.panHandlers}>
        {children}
      </Animated.View>
    </View>
  );
}

export const SwipeableRow = memo(SwipeableRowBase);

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    actions: { position: "absolute", right: 0, top: 0, bottom: 0, width: REVEAL, flexDirection: "row" },
    action: { width: ACTION_WIDTH, alignItems: "center", justifyContent: "center" },
    edit: { backgroundColor: colors.editActionBg },
    editText: { fontFamily: fontFamily.semibold, fontSize: 13, color: colors.editActionText },
    delete: { backgroundColor: colors.dangerFill },
    deleteText: { fontFamily: fontFamily.semibold, fontSize: 13, color: colors.onPrimary },
    front: { backgroundColor: colors.surface },
  });
