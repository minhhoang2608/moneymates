import { StyleSheet, Text, TextInput, View, type TextInputProps } from "react-native";

import { LockIcon } from "@/components/icons";
import { vi } from "@/i18n/vi";
import { fontFamily, fontSize, radii } from "@/theme";
import { useTheme, type Theme } from "@/theme/ThemeProvider";
import { useThemedStyles } from "@/theme/useThemedStyles";

const t = vi.groups;

type Props = {
  currency: string;
  value: string;
  onChangeText: (text: string) => void;
  /** False shows the locked look (a payment exists). */
  editable?: boolean;
  /** Shown under the row. */
  hint?: string;
  /** Show the "Tỷ giá sang tiền Việt" label above the row. */
  label?: string;
  /** Prefix of the test ids: `<prefix>-input`, `<prefix>-prefix`, `<prefix>-label`, `<prefix>-hint`. */
  testIDPrefix?: string;
  onFocus?: () => void;
  onBlur?: () => void;
  onSubmitEditing?: () => void;
  returnKeyType?: TextInputProps["returnKeyType"];
  submitBehavior?: TextInputProps["submitBehavior"];
};

/** "1 USD = [ Ví dụ 26.000 ] đ": the exchange-rate row shared by the group form and the pay confirmation. */
export function ExchangeRateField({
  currency,
  value,
  onChangeText,
  editable = true,
  hint,
  label,
  testIDPrefix = "group-rate",
  onFocus,
  onBlur,
  onSubmitEditing,
  returnKeyType,
  submitBehavior,
}: Props) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  return (
    <View style={styles.block}>
      {label ? (
        <Text testID={`${testIDPrefix}-label`} style={styles.label}>
          {label}
        </Text>
      ) : null}
      <View style={styles.row}>
        <Text testID={`${testIDPrefix}-prefix`} style={styles.prefix}>
          {t.ratePrefix(currency)}
        </Text>
        <View style={styles.box}>
          <TextInput
            testID={`${testIDPrefix}-input`}
            style={[styles.input, !editable && { color: colors.textMuted }]}
            value={value}
            editable={editable}
            keyboardType="decimal-pad"
            placeholder={t.ratePlaceholder}
            placeholderTextColor={colors.textMuted}
            onChangeText={onChangeText}
            onFocus={onFocus}
            onBlur={onBlur}
            onSubmitEditing={onSubmitEditing}
            returnKeyType={returnKeyType}
            submitBehavior={submitBehavior}
          />
          <Text style={styles.suffix}>{t.rateSuffix}</Text>
        </View>
      </View>
      {hint ? (
        <View style={styles.hintRow}>
          <Text testID={`${testIDPrefix}-hint`} style={[styles.hint, styles.hintText]}>
            {hint}
          </Text>
          {!editable && <LockIcon color={colors.textMuted} size={18} />}
        </View>
      ) : null}
    </View>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    block: { gap: 6 },
    label: { fontFamily: fontFamily.regular, fontSize: fontSize.secondary, color: colors.textMuted },
    row: { flexDirection: "row", alignItems: "center", gap: 8 },
    prefix: { fontFamily: fontFamily.semibold, fontSize: fontSize.body, color: colors.text },
    box: {
      flex: 1,
      height: 44,
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      borderRadius: radii.sm,
      borderWidth: 1,
      borderColor: colors.border,
      paddingHorizontal: 12,
    },
    suffix: { fontFamily: fontFamily.regular, fontSize: fontSize.body, color: colors.textMuted },
    input: {
      flex: 1,
      padding: 0,
      backgroundColor: "transparent",
      fontFamily: fontFamily.regular,
      fontSize: fontSize.body,
      color: colors.text,
    },
    hintRow: { flexDirection: "row", alignItems: "center", gap: 8 },
    hint: { fontFamily: fontFamily.regular, fontSize: fontSize.caption, color: colors.textMuted },
    hintText: { flex: 1 },
  });
