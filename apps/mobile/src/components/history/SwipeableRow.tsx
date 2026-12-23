import { memo, useEffect, useRef, useState, type ReactNode } from "react";
import { Animated, PanResponder, StyleSheet, Text, View } from "react-native";

import { PressableScale } from "@/components/PressableScale";
import { vi } from "@/i18n/vi";
import { fontFamily } from "@/theme";
import type { Theme } from "@/theme/ThemeProvider";
import { useThemedStyles } from "@/theme/useThemedStyles";

const ACTION_WIDTH = 72;
const REVEAL = ACTION_WIDTH * 2;
const FULL_SWIPE = 200;

/**
 * Swipe left to reveal "Sửa" and "Xoá" (design: 144px, two actions). A full swipe only asks to delete
 * (`onDelete` opens the confirm popup), it never deletes by itself. The slide uses the native driver.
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
  const [st] = useState(() => ({ x: new Animated.Value(0), open: false }));
  const deleteRef = useRef(onDelete);
  const editRef = useRef(onEdit);
  useEffect(() => {
    deleteRef.current = onDelete;
    editRef.current = onEdit;
  });

  // Handlers only read refs inside gesture callbacks, never during render.
  // eslint-disable-next-line react-hooks/refs
  const [pan] = useState(() => {
    const snap = (to: number) => {
      st.open = to !== 0;
      Animated.timing(st.x, { toValue: to, duration: 150, useNativeDriver: true }).start();
    };
    return PanResponder.create({
      onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dx) > 10 && Math.abs(g.dx) > Math.abs(g.dy),
      onPanResponderMove: (_e, g) => {
        st.x.setValue(Math.min(0, (st.open ? -REVEAL : 0) + g.dx));
      },
      onPanResponderRelease: (_e, g) => {
        const pos = (st.open ? -REVEAL : 0) + g.dx;
        if (pos < -FULL_SWIPE) {
          snap(0);
          deleteRef.current();
        } else snap(pos < -REVEAL / 2 ? -REVEAL : 0);
      },
      onPanResponderTerminate: () => snap(st.open ? -REVEAL : 0),
    });
  });

  const actions = [{ name: "delete", label: vi.expenseDelete.delete }];
  if (onEdit) actions.unshift({ name: "edit", label: vi.expenseDelete.edit });

  return (
    <View
      accessible
      accessibilityActions={actions}
      onAccessibilityAction={(e) => {
        if (e.nativeEvent.actionName === "delete") deleteRef.current();
        if (e.nativeEvent.actionName === "edit") editRef.current?.();
      }}
    >
      <View style={styles.actions}>
        {onEdit ? (
          <PressableScale
            testID={`${testIDPrefix}-edit-${id}`}
            accessibilityRole="button"
            accessibilityLabel={vi.expenseDelete.edit}
            onPress={() => editRef.current?.()}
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
          onPress={() => deleteRef.current()}
          style={[styles.action, styles.delete]}
        >
          <Text style={styles.deleteText}>{vi.expenseDelete.delete}</Text>
        </PressableScale>
      </View>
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
