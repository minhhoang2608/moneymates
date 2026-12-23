import { Image, StyleSheet, Text, View } from "react-native";
import { GradientButton } from "@/components/GradientButton";

import { vi } from "@/i18n/vi";
import { fontFamily, fontSize, radii } from "@/theme";
import type { Theme } from "@/theme/ThemeProvider";
import { useThemedStyles } from "@/theme/useThemedStyles";

export function LockScreen({ onRetry }: { onRetry: () => void }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View testID="app-lock-screen" style={styles.root}>
      <Image source={require("../../../assets/icon.png")} style={styles.logo} />
      <Text style={styles.title}>{vi.appLock.title}</Text>
      <Text style={styles.subtitle}>{vi.appLock.subtitle}</Text>
      <GradientButton testID="app-lock-retry" label={vi.appLock.retry} onPress={onRetry} style={styles.button} />
    </View>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    root: {
      position: "absolute",
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: colors.background,
      alignItems: "center",
      justifyContent: "center",
      padding: 32,
    },
    logo: { width: 88, height: 88, borderRadius: radii.card, marginBottom: 24 },
    title: { fontFamily: fontFamily.bold, fontSize: fontSize.heading, color: colors.text, textAlign: "center" },
    subtitle: { fontFamily: fontFamily.regular, color: colors.textMuted, marginTop: 8, textAlign: "center" },
    button: { marginTop: 28, paddingHorizontal: 32 },
  });
