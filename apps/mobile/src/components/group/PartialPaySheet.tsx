import { useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";

import { AnimatedSheet } from "@/components/AnimatedSheet";
import { useFormKeys } from "@/components/keyboard";
import { GradientButton } from "@/components/GradientButton";
import { CloseIcon } from "@/components/icons";
import { PressableScale } from "@/components/PressableScale";
import { vi } from "@/i18n/vi";
import { haptics } from "@/lib/haptics";
import { formatVnd } from "@/lib/money";
import {
  parsePaymentInput,
  quickAmounts,
  remainingAmount,
  validatePartialPayment,
  type PartialPaymentReason,
} from "@/lib/settlement";
import { fontFamily, fontSize, radii } from "@/theme";
import { useTheme, type Theme } from "@/theme/ThemeProvider";
import { useThemedStyles } from "@/theme/useThemedStyles";

const t = vi.partialPay;

export type PartialPayTarget = {
  memberId: string;
  name: string;
  /** "Tôi trả <Tên>": I am the one paying. */
  iPay: boolean;
  /** Still to pay before this payment (integer VND). */
  remaining: number;
  /** Foreign groups: the remaining in the group currency ("35,50 USD"), a small line under "Còn …". */
  original?: string;
};

function reasonText(reason: PartialPaymentReason, remaining: number): string {
  switch (reason) {
    case "zero":
    case "negative":
      return t.zero;
    case "above_remaining":
      return t.above(formatVnd(remaining));
    case "nothing_remaining":
      return t.nothing;
    case "not_integer":
      return t.invalid;
  }
}

/** "<Tên> đã trả bao nhiêu?": records one payment, in full or in part (docs/design PartialPay). */
export function PartialPaySheet({
  visible,
  target,
  onClose,
  onSave,
}: {
  visible: boolean;
  /** Kept while the sheet slides out. Give the sheet a new `key` to open it again with a fresh amount. */
  target: PartialPayTarget | null;
  onClose: () => void;
  onSave: (target: PartialPayTarget, amount: number) => void;
}) {
  return (
    <AnimatedSheet
      visible={visible}
      onClose={onClose}
      variant="sheet"
      testID="partial-pay-modal"
      backdropTestID="partial-pay-scrim"
      backdropLabel={t.close}
    >
      {target ? <Form target={target} onClose={onClose} onSave={onSave} /> : null}
    </AnimatedSheet>
  );
}

function Form({
  target,
  onClose,
  onSave,
}: {
  target: PartialPayTarget;
  onClose: () => void;
  onSave: (target: PartialPayTarget, amount: number) => void;
}) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const { name, iPay, remaining } = target;
  const payer = iPay ? vi.groups.me : name;
  const [text, setText] = useState(formatVnd(remaining));
  const [saving, setSaving] = useState(false);

  const amount = parsePaymentInput(text);
  const check = validatePartialPayment(amount ?? Number.NaN, remaining);
  const valid = check.ok && amount !== null;
  const after = remainingAmount(remaining, valid ? [{ amount }] : []);
  const quick = quickAmounts(remaining);

  const fill = (value: number) => {
    haptics.selection();
    setText(formatVnd(value));
  };
  const save = () => {
    if (saving || !valid) return;
    setSaving(true);
    haptics.light();
    onSave(target, amount);
  };

  const keys = useFormKeys(["amount"], {
    validate: () =>
      check.ok && amount !== null ? null : reasonText(check.ok ? "not_integer" : check.reason, remaining),
    onAction: save,
  });

  return (
    <View style={styles.sheet} testID="partial-pay-sheet" accessibilityViewIsModal>
      <View style={styles.head}>
        <View style={styles.headText}>
          <Text style={styles.title} testID="partial-pay-title">
            {iPay ? t.titleIPay(name) : t.title(name)}
          </Text>
          <Text style={styles.sub} testID="partial-pay-left">
            {t.left(formatVnd(remaining))}
          </Text>
          {target.original ? (
            <Text style={styles.sub} testID="partial-pay-original">
              {target.original}
            </Text>
          ) : null}
        </View>
        <PressableScale
          testID="partial-pay-close"
          accessibilityRole="button"
          accessibilityLabel={t.close}
          style={styles.close}
          onPress={onClose}
        >
          <CloseIcon color={colors.text} size={18} />
        </PressableScale>
      </View>
      <TextInput
        testID="partial-pay-input"
        {...keys.field("amount", { mode: "done-submit", keyboardType: "numbers-and-punctuation" })}
        accessibilityLabel={t.amountA11y(payer)}
        style={[styles.input, !check.ok && styles.inputError]}
        value={text}
        onChangeText={setText}
        onBlur={() => {
          if (amount !== null && amount > 0) setText(formatVnd(amount));
        }}
        selectTextOnFocus
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="numbers-and-punctuation"
        placeholder={formatVnd(0)}
        placeholderTextColor={colors.textMuted}
      />
      {check.ok ? null : (
        <Text style={styles.error} testID="partial-pay-error" accessibilityLiveRegion="polite">
          {reasonText(check.reason, remaining)}
        </Text>
      )}
      <View style={styles.quick}>
        <PressableScale
          testID="partial-pay-full"
          accessibilityRole="button"
          style={styles.chip}
          onPress={() => fill(quick.full)}
        >
          <Text style={styles.chipText}>{t.full(formatVnd(quick.full))}</Text>
        </PressableScale>
        {quick.half !== null ? (
          <PressableScale
            testID="partial-pay-half"
            accessibilityRole="button"
            accessibilityLabel={`${t.half} ${formatVnd(quick.half)}`}
            style={styles.chip}
            onPress={() => fill(quick.half as number)}
          >
            <Text style={styles.chipText}>{t.half}</Text>
          </PressableScale>
        ) : null}
      </View>
      <View style={styles.after}>
        <Text style={styles.afterText}>{t.after(payer)}</Text>
        <Text style={[styles.afterText, styles.afterValue]} testID="partial-pay-after">
          {formatVnd(after)}
        </Text>
      </View>
      <GradientButton
        testID="partial-pay-save"
        label={valid ? t.save(formatVnd(amount)) : t.saveEmpty}
        disabled={!valid || saving}
        onPress={keys.submit}
      />
    </View>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    sheet: {
      flexShrink: 1,
      backgroundColor: colors.surface,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      paddingHorizontal: 20,
      paddingTop: 18,
      paddingBottom: 28,
      gap: 12,
    },
    head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
    headText: { flex: 1, gap: 2 },
    title: { fontFamily: fontFamily.bold, fontSize: fontSize.title, color: colors.text },
    sub: { fontFamily: fontFamily.regular, fontSize: fontSize.secondary, color: colors.textMuted },
    close: {
      width: 44,
      height: 44,
      borderRadius: 22,
      backgroundColor: colors.segmentBg,
      alignItems: "center",
      justifyContent: "center",
    },
    input: {
      height: 68,
      borderWidth: 2,
      borderColor: colors.primary,
      borderRadius: 16,
      backgroundColor: colors.surface,
      paddingHorizontal: 16,
      paddingVertical: 0,
      fontFamily: fontFamily.bold,
      fontSize: 28,
      color: colors.text,
    },
    inputError: { borderColor: colors.danger },
    error: { fontFamily: fontFamily.regular, fontSize: fontSize.secondary, color: colors.danger },
    quick: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    chip: {
      minHeight: 44,
      paddingHorizontal: 14,
      borderRadius: 22,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      alignItems: "center",
      justifyContent: "center",
    },
    chipText: { fontFamily: fontFamily.regular, fontSize: fontSize.secondary, color: colors.text },
    after: {
      flexDirection: "row",
      justifyContent: "space-between",
      backgroundColor: colors.primarySoft,
      borderRadius: radii.input,
      paddingHorizontal: 14,
      paddingVertical: 12,
    },
    afterText: { fontFamily: fontFamily.regular, fontSize: fontSize.body, color: colors.primary },
    afterValue: { fontFamily: fontFamily.bold },
  });
