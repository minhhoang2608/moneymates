import { Keyboard, StyleSheet, TextInput, View, type TextInputProps } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";

import { fontFamily, fontSize, radii } from "@/theme";
import { useTheme, type Theme } from "@/theme/ThemeProvider";
import { useThemedStyles } from "@/theme/useThemedStyles";

/** Search box with a magnifier on the left (History and onboarding boards). Other props go to the TextInput. */
export function SearchField({ iconTestID, onSubmitEditing, ...input }: TextInputProps & { iconTestID?: string }) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  return (
    <View style={styles.field} testID={input.testID ? `${input.testID}-field` : undefined}>
      <Svg
        testID={iconTestID}
        width={18}
        height={18}
        viewBox="0 0 24 24"
        fill="none"
        stroke={colors.textMuted}
        strokeWidth={1.8}
        strokeLinecap="round"
      >
        <Circle cx={11} cy={11} r={7} />
        <Path d="m20 20-3.5-3.5" />
      </Svg>
      <TextInput
        placeholderTextColor={colors.textMuted}
        returnKeyType="search"
        submitBehavior="blurAndSubmit"
        {...input}
        onSubmitEditing={(e) => {
          onSubmitEditing?.(e);
          Keyboard.dismiss();
        }}
        style={styles.input}
      />
    </View>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    field: {
      height: 44,
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      paddingHorizontal: 12,
      borderRadius: radii.input,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    input: { flex: 1, padding: 0, fontFamily: fontFamily.regular, fontSize: fontSize.body, color: colors.text },
  });
