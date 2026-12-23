import { StyleSheet, Text, View } from "react-native";

import { GradientFill } from "@/components/GradientButton";
import { fontFamily } from "@/theme";
import type { Theme } from "@/theme/ThemeProvider";
import { memberColors } from "@/theme/tokens";
import { useThemedStyles } from "@/theme/useThemedStyles";

/** Initial-letter avatar. `index` picks the colour; index 0 is "Tôi" (brand gradient). */
export function Avatar({
  name,
  index,
  size,
  overlap = false,
}: {
  name: string;
  index: number;
  size: number;
  overlap?: boolean;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View
      style={[
        styles.root,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: index === 0 ? undefined : memberColors[(index - 1) % memberColors.length],
        },
        overlap && styles.overlap,
      ]}
    >
      {index === 0 ? <GradientFill id="avatar-me" /> : null}
      <Text style={[styles.text, { fontSize: size > 30 ? 12 : 11 }]}>{(name.trim()[0] ?? "?").toUpperCase()}</Text>
    </View>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    root: {
      overflow: "hidden",
      alignItems: "center",
      justifyContent: "center",
      borderWidth: 2,
      borderColor: colors.surface,
    },
    overlap: { marginLeft: -8 },
    text: { fontFamily: fontFamily.bold, color: colors.onPrimary },
  });
