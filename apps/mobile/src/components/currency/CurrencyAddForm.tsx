import { useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";

import { GradientButton } from "@/components/GradientButton";
import { PressableScale } from "@/components/PressableScale";
import { CloseIcon } from "@/components/icons";
import { KeyboardAccessoryBar, useFormKeys } from "@/components/keyboard";
import { KeyboardScrollView } from "@/components/keyboard/KeyboardScrollView";
import type { NewCustomCurrency } from "@/db/repositories/customCurrencyRepository";
import { vi } from "@/i18n/vi";
import { CustomCurrencyError } from "@/lib/currency/errors";
import { fontFamily, fontSize, radii } from "@/theme";
import { segmentShadow } from "./formStyles";
import { useTheme, type Theme } from "@/theme/ThemeProvider";
import { useThemedStyles } from "@/theme/useThemedStyles";

const t = vi.currency;

type Props = {
  /** Code to start with, for example the 3 letters the user searched for. */
  initialCode?: string;
  onSubmit: (c: NewCustomCurrency) => Promise<unknown>;
  onClose: () => void;
};

/** "Thêm loại tiền" form shown inside the currency picker sheet. */
export function CurrencyAddForm({ initialCode = "", onSubmit, onClose }: Props) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const [code, setCode] = useState(initialCode.toUpperCase());
  const [name, setName] = useState("");
  const [decimals, setDecimals] = useState<0 | 2>(0);
  const [error, setError] = useState<string | null>(null);

  const valid = /^[A-Za-z]{3}$/.test(code) && name.trim() !== "";
  const keys = useFormKeys(["code", "name"], {
    validate: () => (valid ? null : "invalid"),
    onAction: async () => {
      try {
        await onSubmit({ code, name: name.trim(), decimals });
      } catch (e) {
        if (e instanceof CustomCurrencyError && e.code === "duplicate") setError(t.duplicate);
        else throw e;
      }
    },
  });

  const segment = (value: 0 | 2, label: string) => {
    const on = decimals === value;
    return (
      <PressableScale
        testID={`currency-decimals-${value}`}
        accessibilityRole="radio"
        accessibilityState={{ selected: on }}
        style={[styles.segment, on && styles.segmentOn]}
        onPress={() => setDecimals(value)}
      >
        <Text style={[styles.segmentText, on && styles.segmentTextOn]}>{label}</Text>
      </PressableScale>
    );
  };

  return (
    <View style={styles.form} testID="currency-add-form">
      <View style={styles.header}>
        <Text accessibilityRole="header" style={styles.title}>
          {t.addTitle}
        </Text>
        <PressableScale testID="currency-add-close" accessibilityLabel={t.close} style={styles.close} onPress={onClose}>
          <CloseIcon color={colors.text} size={18} strokeWidth={2} />
        </PressableScale>
      </View>

      <KeyboardScrollView
        testID="currency-add-scroll"
        style={styles.scroll}
        contentContainerStyle={styles.body}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={styles.label}>{t.codeLabel}</Text>
        <TextInput
          testID="currency-add-code"
          accessibilityLabel={t.codeLabel}
          style={styles.input}
          value={code}
          onChangeText={(v) => {
            setCode(v);
            setError(null);
          }}
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={3}
          placeholderTextColor={colors.textMuted}
          {...keys.field("code", { mode: "next" })}
        />
        <Text style={styles.hint}>{t.codeHint}</Text>
        {error && (
          <Text testID="currency-add-error" accessibilityRole="alert" style={styles.error}>
            {error}
          </Text>
        )}

        <Text style={styles.label}>{t.nameLabel}</Text>
        <TextInput
          testID="currency-add-name"
          accessibilityLabel={t.nameLabel}
          style={styles.input}
          value={name}
          onChangeText={setName}
          autoCorrect={false}
          placeholderTextColor={colors.textMuted}
          {...keys.field("name", { mode: "done-submit" })}
        />

        <Text style={styles.label}>{t.decimalsLabel}</Text>
        <View style={styles.segments} accessibilityRole="radiogroup">
          {segment(0, t.decimalsNone)}
          {segment(2, t.decimalsTwo)}
        </View>

        <Text style={styles.note}>{t.addNote}</Text>
        <GradientButton testID="currency-add-submit" label={t.addSubmit} disabled={!valid} onPress={keys.submit} />
      </KeyboardScrollView>
      <KeyboardAccessoryBar keys={keys} />
    </View>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    form: { flex: 1, gap: 8 },
    scroll: { flexShrink: 1 },
    body: { gap: 8, paddingBottom: 8 },
    header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 4 },
    title: { fontFamily: fontFamily.semibold, fontSize: fontSize.title, color: colors.text },
    close: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: colors.segmentBg,
      alignItems: "center",
      justifyContent: "center",
    },
    label: {
      fontFamily: fontFamily.regular,
      fontSize: fontSize.secondary,
      color: colors.textMuted,
      marginTop: 8,
      marginBottom: -2,
    },
    input: {
      height: 48,
      borderRadius: radii.sm,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      paddingHorizontal: 12,
      fontFamily: fontFamily.regular,
      fontSize: fontSize.row,
      color: colors.text,
    },
    hint: { fontFamily: fontFamily.regular, fontSize: fontSize.caption, color: colors.textMuted },
    error: { fontFamily: fontFamily.medium, fontSize: fontSize.caption, color: colors.danger },
    segments: { flexDirection: "row", gap: 4, padding: 4, borderRadius: 12, backgroundColor: colors.segmentBg },
    segment: { flex: 1, minHeight: 44, borderRadius: 9, alignItems: "center", justifyContent: "center" },
    segmentOn: { backgroundColor: colors.surface, ...segmentShadow },
    segmentText: { fontFamily: fontFamily.medium, fontSize: fontSize.caption, color: colors.textMuted },
    segmentTextOn: { fontFamily: fontFamily.semibold, color: colors.primary },
    note: { fontFamily: fontFamily.regular, fontSize: fontSize.caption, color: colors.textMuted, lineHeight: 18 },
  });
