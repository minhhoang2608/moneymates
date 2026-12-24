import { StyleSheet, View } from "react-native";

import { GradientFill } from "@/components/GradientButton";
import { MicIcon } from "@/components/icons";
import { PressableScale } from "@/components/PressableScale";
import { useTheme } from "@/theme/ThemeProvider";

type Props = {
  /** True shows the stop square, false the mic. */
  listening: boolean;
  onPress: () => void;
  label: string;
  testID: string;
};

/** 72px white circle: a brand-gradient square while listening (no ring), the mic otherwise. */
export function VoiceStopButton({ listening, onPress, label, testID }: Props) {
  const { colors } = useTheme();
  return (
    <PressableScale
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={styles.btn}
    >
      {listening ? (
        <View testID={`${testID}-square`} style={styles.square}>
          <GradientFill id={`${testID}-grad`} />
        </View>
      ) : (
        <MicIcon color={colors.primary} size={30} />
      )}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  btn: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  square: { width: 24, height: 24, borderRadius: 6, overflow: "hidden" },
});
