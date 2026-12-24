import { useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";

import { ConfirmPopup } from "@/components/ConfirmPopup";
import { GradientButton } from "@/components/GradientButton";
import { PressableScale } from "@/components/PressableScale";
import { CloseIcon } from "@/components/icons";
import { KeyboardAccessoryBar, useFormKeys } from "@/components/keyboard";
import type {
  CustomCurrencyPatch,
  CustomCurrencyRow,
  GroupsUsingCurrency,
} from "@/db/repositories/customCurrencyRepository";
import { vi } from "@/i18n/vi";
import { CustomCurrencyError } from "@/lib/currency/errors";
import { fontFamily, fontSize, radii } from "@/theme";
import { segmentShadow } from "./formStyles";
import { useTheme, type Theme } from "@/theme/ThemeProvider";
import { useThemedStyles } from "@/theme/useThemedStyles";

const t = vi.currency;

type Props = {
  row: CustomCurrencyRow;
  usage: GroupsUsingCurrency;
  onSave: (patch: CustomCurrencyPatch) => Promise<unknown>;
  onDelete: () => Promise<unknown>;
  onClose: () => void;
};

/** "Sửa loại tiền" form inside the currency picker sheet. Locked (name only) while a group uses the currency. */
export function CurrencyEditForm({ row, usage, onSave, onDelete, onClose }: Props) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const locked = usage.count > 0;
  const [code, setCode] = useState(row.code);
  const [name, setName] = useState(row.name);
  const [decimals, setDecimals] = useState<0 | 2>(row.decimals === 2 ? 2 : 0);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  const valid = (locked || /^[A-Za-z]{3}$/.test(code)) && name.trim() !== "";
  const keys = useFormKeys(["code", "name"], {
    validate: () => (valid ? null : "invalid"),
    onAction: async () => {
      try {
        await onSave(locked ? { name: name.trim() } : { code, name: name.trim(), decimals });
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
        testID={`currency-edit-decimals-${value}`}
        accessibilityRole="radio"
        accessibilityState={{ selected: on, disabled: locked }}
        disabled={locked}
        style={[styles.segment, on && styles.segmentOn, on && locked && styles.segmentOnLocked]}
        onPress={() => setDecimals(value)}
      >
        <Text style={[styles.segmentText, on && styles.segmentTextOn, locked && styles.segmentTextLocked]}>
          {label}
        </Text>
      </PressableScale>
    );
  };

  return (
    <View style={styles.form} testID="currency-edit-form">
      <View style={styles.header}>
        <Text accessibilityRole="header" style={styles.title}>
          {t.editTitle}
        </Text>
        <PressableScale
          testID="currency-edit-close"
          accessibilityLabel={t.close}
          style={styles.close}
          onPress={onClose}
        >
          <CloseIcon color={colors.text} size={18} strokeWidth={2} />
        </PressableScale>
      </View>

      <Text style={styles.label}>{t.codeLabel}</Text>
      <TextInput
        testID="currency-edit-code"
        accessibilityLabel={t.codeLabel}
        style={[styles.input, locked && styles.inputLocked]}
        value={code}
        editable={!locked}
        onChangeText={(v) => {
          setCode(v.toUpperCase());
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
        <Text testID="currency-edit-error" accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      )}

      <Text style={styles.label}>{t.nameLabel}</Text>
      <TextInput
        testID="currency-edit-name"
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

      <Text testID="currency-edit-note" style={styles.note}>
        {locked ? t.inUse(usage.count, usage.firstGroupName) : t.unusedNote}
      </Text>
      <GradientButton testID="currency-edit-save" label={t.save} disabled={!valid} onPress={keys.submit} />
      {!locked && (
        <PressableScale
          testID="currency-edit-delete"
          accessibilityRole="button"
          style={styles.delete}
          onPress={() => setConfirming(true)}
        >
          <Text style={styles.deleteText}>{t.delete}</Text>
        </PressableScale>
      )}
      <KeyboardAccessoryBar keys={keys} />
      <ConfirmPopup
        visible={confirming}
        title={t.deleteTitle}
        itemName={row.name}
        itemCaption={row.code}
        message={t.deleteMessage}
        confirmLabel={t.deleteConfirm}
        cancelLabel={t.deleteCancel}
        testID="currency-delete-confirm"
        onCancel={() => setConfirming(false)}
        onConfirm={async () => {
          await onDelete();
          setConfirming(false);
        }}
      />
    </View>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    form: { flex: 1, gap: 8 },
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
    inputLocked: { backgroundColor: colors.fieldDisabled, color: colors.textMuted },
    segmentOnLocked: { shadowOpacity: 0, elevation: 0 },
    segmentTextLocked: { color: colors.textMuted },
    hint: { fontFamily: fontFamily.regular, fontSize: fontSize.caption, color: colors.textMuted },
    error: { fontFamily: fontFamily.medium, fontSize: fontSize.caption, color: colors.danger },
    segments: { flexDirection: "row", gap: 4, padding: 4, borderRadius: 12, backgroundColor: colors.segmentBg },
    segment: { flex: 1, minHeight: 44, borderRadius: 9, alignItems: "center", justifyContent: "center" },
    segmentOn: { backgroundColor: colors.surface, ...segmentShadow },
    segmentText: { fontFamily: fontFamily.medium, fontSize: fontSize.caption, color: colors.textMuted },
    segmentTextOn: { fontFamily: fontFamily.semibold, color: colors.primary },
    note: { fontFamily: fontFamily.regular, fontSize: fontSize.caption, color: colors.textMuted, lineHeight: 18 },
    delete: { minHeight: 44, alignItems: "center", justifyContent: "center" },
    deleteText: { fontFamily: fontFamily.semibold, fontSize: fontSize.row, color: colors.danger },
  });
