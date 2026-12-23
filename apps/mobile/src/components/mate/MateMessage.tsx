import { memo } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";

import { useReduceMotion } from "@/lib/motion";
import type { MateMessage as Message } from "@/stores/mate";
import { fontFamily } from "@/theme";
import { brand } from "@/theme/tokens";
import type { Theme } from "@/theme/ThemeProvider";
import { useThemedStyles } from "@/theme/useThemedStyles";

/** One chat message: the user's gradient bubble, or Mate's card that slides up when it appears. */
export const MateMessageView = memo(function MateMessageView({ message }: { message: Message }) {
  const styles = useThemedStyles(makeStyles);
  const reduce = useReduceMotion();
  if (message.from === "user") {
    return (
      <View testID="mate-msg-user" style={styles.userBubble}>
        <Svg style={StyleSheet.absoluteFill} preserveAspectRatio="none" width="100%" height="100%">
          <Defs>
            <LinearGradient id="mateUserBubble" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor={brand.gradient.from} />
              <Stop offset="1" stopColor={brand.gradient.to} />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height="100%" fill="url(#mateUserBubble)" />
        </Svg>
        <Text style={styles.userText}>{message.text}</Text>
      </View>
    );
  }
  return (
    <Animated.View
      testID="mate-msg-mate"
      entering={reduce ? undefined : FadeInDown.duration(300)}
      style={styles.mateCard}
    >
      <Text style={styles.mateText}>{message.text}</Text>
    </Animated.View>
  );
});

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    userBubble: {
      alignSelf: "flex-end",
      maxWidth: 270,
      overflow: "hidden",
      borderRadius: 18,
      borderBottomRightRadius: 4,
      paddingHorizontal: 14,
      paddingVertical: 10,
      backgroundColor: brand.gradient.from,
    },
    userText: { color: colors.onPrimary, fontSize: 14, lineHeight: 20, fontFamily: fontFamily.regular },
    mateCard: {
      alignSelf: "flex-start",
      maxWidth: "88%",
      backgroundColor: colors.surface,
      borderRadius: 18,
      borderBottomLeftRadius: 4,
      paddingHorizontal: 14,
      paddingVertical: 12,
    },
    mateText: { color: colors.text, fontSize: 14, lineHeight: 20, fontFamily: fontFamily.regular },
  });
