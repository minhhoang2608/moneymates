import { useEffect } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";

import type { MateChatMessage } from "@/stores/mate";
import { fontFamily, fontSize } from "@/theme";
import { brand } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";

/** Slide-up distance of a new Mate card, in px. */
export const CARD_SLIDE = 14;

export function MateMessage({ message, reduceMotion }: { message: MateChatMessage; reduceMotion: boolean }) {
  const { colors } = useTheme();
  const mine = message.kind === "user";
  const enter = useSharedValue(reduceMotion || mine ? 1 : 0);
  useEffect(() => {
    if (!reduceMotion && !mine) enter.set(withTiming(1, { duration: 380 }));
  }, [reduceMotion, mine, enter]);
  const style = useAnimatedStyle(() => ({
    opacity: enter.value,
    transform: [{ translateY: (1 - enter.value) * CARD_SLIDE }],
  }));

  if (mine) {
    return (
      <View testID="mate-msg-user" style={[styles.bubble, styles.mine]}>
        <Svg style={StyleSheet.absoluteFill} preserveAspectRatio="none">
          <Defs>
            <LinearGradient id="mineGradient" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor={brand.gradient.from} />
              <Stop offset="1" stopColor={brand.gradient.to} />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height="100%" fill="url(#mineGradient)" />
        </Svg>
        <Text style={[styles.text, { color: colors.onPrimary }]}>{message.text}</Text>
      </View>
    );
  }
  return (
    <Animated.View
      testID={message.kind === "error" ? "mate-msg-error" : "mate-msg-mate"}
      style={[
        styles.bubble,
        styles.theirs,
        { backgroundColor: colors.surface, borderColor: message.kind === "error" ? colors.danger : colors.border },
        style,
      ]}
    >
      <Text style={[styles.text, { color: colors.text }]}>{message.text}</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  bubble: { maxWidth: "82%", borderRadius: 18, paddingHorizontal: 14, paddingVertical: 10, overflow: "hidden" },
  mine: { alignSelf: "flex-end", borderBottomRightRadius: 6 },
  theirs: { alignSelf: "flex-start", borderBottomLeftRadius: 6, borderWidth: 1 },
  text: { fontFamily: fontFamily.regular, fontSize: fontSize.row, lineHeight: 21 },
});
