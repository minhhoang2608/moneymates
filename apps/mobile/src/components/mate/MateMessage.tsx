import { useEffect } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";

import { PressableScale } from "@/components/PressableScale";
import { useMate, type MateChatMessage } from "@/stores/mate";
import { fontFamily, fontSize } from "@/theme";
import { brand } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";

import { MateAnswerCard } from "./MateAnswerCard";
import { MateExpenseCard } from "./MateExpenseCard";
import { MateRobot } from "./MateRobot";

/** Slide-up distance of a new Mate card, in px. */
export const CARD_SLIDE = 14;

type Props = {
  message: MateChatMessage;
  reduceMotion: boolean;
  /** "Chưa đúng? Sửa lại" on an expense card. */
  onFix?: (txnId: string) => void;
  /** "Mở Tổng kết" on an answer card. */
  onOpenSummary?: (groupId: string) => void;
  /** Handles the buttons itself, for a message that is not in the chat list yet. */
  onAction?: (index: number, testID: string) => void;
};

export function MateMessage({ message, reduceMotion, onFix, onOpenSummary, onAction }: Props) {
  const { colors, pastels } = useTheme();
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
  if (message.kind === "notice") {
    return (
      <Animated.View
        testID="mate-msg-notice"
        accessibilityRole="alert"
        style={[styles.notice, { backgroundColor: pastels.violet.bg }, style]}
      >
        <Text style={[styles.noticeText, { color: colors.primary }]}>{message.text}</Text>
      </Animated.View>
    );
  }
  return (
    <Animated.View style={[styles.line, style]}>
      <MateRobot size={30} active={false} />
      <View style={styles.content}>
        {message.card ? (
          <MateExpenseCard card={message.card} onFix={(id) => onFix?.(id)} />
        ) : message.answer ? (
          <MateAnswerCard answer={message.answer} onOpenSummary={(id) => onOpenSummary?.(id)} />
        ) : (
          <View
            testID={message.kind === "error" ? "mate-msg-error" : "mate-msg-mate"}
            style={[
              styles.bubble,
              styles.theirs,
              {
                backgroundColor: colors.surface,
                borderColor: message.kind === "error" ? colors.danger : colors.border,
              },
            ]}
          >
            <Text style={[styles.text, { color: colors.text }]}>{message.text}</Text>
          </View>
        )}
        {message.actions ? (
          <View style={styles.actions}>
            {message.actions.map((a, i) => (
              <PressableScale
                key={`${i}-${a.label}`}
                testID={onAction ? `mate-slow-${i === 0 ? "cancel" : "manual"}` : `mate-action-${i}`}
                accessibilityRole="button"
                onPress={() => (onAction ? onAction(i, "") : void useMate.getState().act(message.id, i))}
                style={[styles.action, { borderColor: colors.primary, backgroundColor: colors.surface }]}
              >
                <Text style={[styles.actionText, { color: colors.primary }]}>{a.label}</Text>
              </PressableScale>
            ))}
          </View>
        ) : null}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: "row", alignItems: "flex-end", gap: 8 },
  content: { flex: 1, minWidth: 0, alignItems: "flex-start", gap: 8 },
  notice: { alignSelf: "center", borderRadius: 14, paddingHorizontal: 12, paddingVertical: 6 },
  noticeText: { fontFamily: fontFamily.semibold, fontSize: fontSize.caption },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  action: { minHeight: 44, borderRadius: 22, borderWidth: 1.5, paddingHorizontal: 14, justifyContent: "center" },
  actionText: { fontFamily: fontFamily.semibold, fontSize: fontSize.secondary },
  bubble: { maxWidth: "82%", borderRadius: 18, paddingHorizontal: 14, paddingVertical: 10, overflow: "hidden" },
  mine: { alignSelf: "flex-end", borderBottomRightRadius: 4 },
  theirs: { maxWidth: "100%", alignSelf: "flex-start", borderBottomLeftRadius: 4, borderWidth: 1 },
  text: { fontFamily: fontFamily.regular, fontSize: fontSize.body, lineHeight: 20 },
});
