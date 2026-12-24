import { useEffect } from "react";
import { StyleSheet, Text } from "react-native";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";

import { GradientFill } from "@/components/GradientButton";
import { VoiceBars } from "@/components/voice/VoiceBars";
import { VoiceStopButton } from "@/components/voice/VoiceStopButton";
import { vi } from "@/i18n/vi";
import { useReduceMotion } from "@/lib/motion";
import { fontFamily, fontSize } from "@/theme";

type Props = {
  text: string;
  level: number | null;
  onStop: () => void;
};

/** Gradient sheet over the Mate composer while listening (ChatVoice design). Stop puts the text in the input. */
export function MateListeningSheet({ text, level, onStop }: Props) {
  const reduceMotion = useReduceMotion();
  const y = useSharedValue(reduceMotion ? 0 : 1);
  useEffect(() => {
    if (!reduceMotion) y.set(withTiming(0, { duration: 250, easing: Easing.bezier(0, 0, 0.58, 1) }));
  }, [reduceMotion, y]);
  const slide = useAnimatedStyle(() => ({ transform: [{ translateY: `${y.value * 100}%` as never }] }));

  return (
    <Animated.View testID="mate-listening-sheet" style={[styles.sheet, slide]}>
      <GradientFill id="mate-listen-grad" />
      <Text style={styles.label}>{vi.voice.listening}</Text>
      <Text testID="mate-listening-text" style={styles.text}>
        {text}
      </Text>
      <VoiceBars active level={level} reduceMotion={reduceMotion} />
      <VoiceStopButton listening onPress={onStop} label={vi.mate.micStop} testID="mate-voice-stop" />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  sheet: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    overflow: "hidden",
    paddingTop: 22,
    paddingHorizontal: 24,
    paddingBottom: 30,
    gap: 14,
    alignItems: "center",
  },
  label: { fontFamily: fontFamily.semibold, fontSize: 13, color: "#FFFFFF" },
  text: { fontFamily: fontFamily.semibold, fontSize: fontSize.title, color: "#FFFFFF", textAlign: "center" },
});
