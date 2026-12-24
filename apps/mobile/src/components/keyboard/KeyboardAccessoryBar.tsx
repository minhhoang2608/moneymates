import { InputAccessoryView, Platform, StyleSheet, Text, View } from "react-native";

import { PressableScale } from "../PressableScale";

import { vi } from "@/i18n/vi";
import { fontFamily, fontSize } from "@/theme";
import { type Theme } from "@/theme/ThemeProvider";
import { useThemedStyles } from "@/theme/useThemedStyles";

import type { FormKeys } from "./useFormKeys";

/** iOS-only bar above the keyboard for number-pad fields (they have no return key). Android has a native key. */
export function KeyboardAccessoryBar({
  keys,
}: {
  keys: Pick<FormKeys, "accessoryId" | "focused" | "focusedMode" | "press">;
}) {
  const styles = useThemedStyles(makeStyles);
  if (Platform.OS !== "ios") return null;
  const isNext = keys.focusedMode === "next";
  return (
    <InputAccessoryView nativeID={keys.accessoryId}>
      <View style={styles.bar} testID="keyboard-accessory">
        <PressableScale
          testID={isNext ? "keyboard-accessory-next" : "keyboard-accessory-done"}
          accessibilityRole="button"
          onPress={() => keys.focused && keys.press(keys.focused)}
        >
          <Text style={styles.label}>{isNext ? vi.keyboard.next : vi.keyboard.done}</Text>
        </PressableScale>
      </View>
    </InputAccessoryView>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    bar: {
      flexDirection: "row",
      justifyContent: "flex-end",
      paddingHorizontal: 16,
      paddingVertical: 10,
      backgroundColor: colors.surface,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
    },
    label: { fontFamily: fontFamily.semibold, fontSize: fontSize.body, color: colors.primary },
  });
