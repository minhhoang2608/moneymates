import { useEffect, useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";

import { KeyboardAccessoryBar, useFormKeys } from "@/components/keyboard";
import { BankPicker } from "@/components/bankAccounts/BankPicker";
import { QrIcon } from "@/components/icons";
import { OnboardingStep, useOnboardingTextStyles } from "@/components/onboarding/OnboardingStep";
import { PressableScale } from "@/components/PressableScale";
import { useRepositories } from "@/db/RepositoriesProvider";
import { useFinishOnboarding } from "@/hooks/useFinishOnboarding";
import { useOnboardingBack } from "@/hooks/useOnboardingBack";
import { vi } from "@/i18n/vi";
import { bankTileColors } from "@/lib/account/display";
import {
  isAccountNoNumeric,
  normalizeHolderName,
  validateAccountForm,
  type AccountFormErrors,
} from "@/lib/account/form";
import { findBankByBin } from "@/lib/vietqr/banks";
import { EMPTY_ACCOUNT, useOnboardingDraft } from "@/stores/onboardingDraft";
import { fontFamily, fontSize, radii } from "@/theme";
import { useTheme, type Theme } from "@/theme/ThemeProvider";
import { useThemedStyles } from "@/theme/useThemedStyles";

const t = vi.onboarding.account;

/** Onboarding step 4/4: receiving bank account, then finish. */
export default function OnboardingAccountScreen() {
  const textStyles = useOnboardingTextStyles();
  const styles = useThemedStyles(makeStyles);
  const finish = useFinishOnboarding();
  const { bankAccounts } = useRepositories();
  const theme = useTheme();
  const back = useOnboardingBack("/onboarding/permissions");
  const { bank, accountNo, holder } = useOnboardingDraft((s) => s.account) ?? EMPTY_ACCOUNT;
  const update = useOnboardingDraft((s) => s.updateAccount);
  const [existingId, setExistingId] = useState<string | null>(null);
  const [errors, setErrors] = useState<AccountFormErrors>({});
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      const row = await bankAccounts.getDefaultAccount();
      if (!active || !row) return;
      setExistingId(row.id);
      // Back on this step after "Quay lại": what was typed wins over the saved account.
      if (useOnboardingDraft.getState().account) return;
      update({ bank: findBankByBin(row.bank_bin) ?? null, accountNo: row.account_no, holder: row.account_name });
    })();
    return () => {
      active = false;
    };
  }, [bankAccounts, update]);

  const tile = bank ? bankTileColors(bank.code, theme) : null;
  const valid = !!bank && isAccountNoNumeric(accountNo) && normalizeHolderName(holder).length > 0;

  const keys = useFormKeys(["onb-account-no", "onb-account-holder"], {
    validate: () => (valid && bank ? null : "invalid"),
    onInvalid: () => setErrors(validateAccountForm({ bank_bin: bank?.bin ?? null, account_no: accountNo })),
    onAction: () => save(),
  });

  async function save() {
    if (busy || !bank) return;
    setErrors({});
    setBusy(true);
    try {
      const input = {
        bank_bin: bank.bin,
        account_no: accountNo.replace(/\s+/g, ""),
        account_name: normalizeHolderName(holder),
      };
      if (existingId) {
        await bankAccounts.updateAccount(existingId, input);
      } else {
        const row = await bankAccounts.addAccount(input);
        await bankAccounts.setDefault(row.id);
      }
      await finish();
    } finally {
      setBusy(false);
    }
  }

  return (
    <OnboardingStep
      step={4}
      onNext={keys.submit}
      onSkip={() => void finish()}
      onBack={back}
      nextLabel={t.finish}
      nextDisabled={!valid}
      testID="onboarding-account"
    >
      <Text style={textStyles.title}>{t.title}</Text>
      <Text style={textStyles.subtitle}>{t.subtitle}</Text>
      <View style={styles.form}>
        <View style={styles.field}>
          <Text style={styles.label}>{t.bank}</Text>
          <PressableScale testID="onb-account-bank" style={styles.input} onPress={() => setPicking(true)}>
            {bank && tile ? (
              <View testID="onb-account-bank-tile" style={[styles.tile, { backgroundColor: tile.bg }]}>
                <Text style={[styles.tileText, { color: tile.fg }]}>{bank.code.slice(0, 2)}</Text>
              </View>
            ) : null}
            <Text style={[styles.bankName, bank ? styles.inputText : styles.placeholder]}>
              {bank?.shortName ?? t.bankPlaceholder}
            </Text>
            <Text style={styles.chevron}>›</Text>
          </PressableScale>
          {errors.bank_required && (
            <Text testID="onb-account-bank-error" style={styles.error}>
              {vi.bankAccounts.bankRequired}
            </Text>
          )}
        </View>
        <View style={styles.field}>
          <Text style={styles.label}>{t.accountNo}</Text>
          <TextInput
            testID="onb-account-no"
            style={[styles.input, styles.inputText]}
            {...keys.field("onb-account-no", { mode: "next", keyboardType: "number-pad" })}
            keyboardType="number-pad"
            value={accountNo}
            onChangeText={(v) => update({ accountNo: v })}
          />
          {errors.account_no_required && (
            <Text testID="onb-account-no-error" style={styles.error}>
              {vi.bankAccounts.accountNoRequired}
            </Text>
          )}
        </View>
        <View style={styles.field}>
          <Text style={styles.label}>{t.holder}</Text>
          <TextInput
            testID="onb-account-holder"
            style={[styles.input, styles.inputText]}
            {...keys.field("onb-account-holder", { mode: "done-submit" })}
            autoCapitalize="characters"
            value={holder}
            onChangeText={(v) => update({ holder: v })}
            onBlur={() => update({ holder: normalizeHolderName(holder) })}
          />
          <Text style={styles.hint}>{t.holderHint}</Text>
        </View>
        <View style={styles.info} testID="onb-account-note">
          <QrIcon color={theme.colors.primary} size={20} />
          <Text style={styles.infoText}>{t.info}</Text>
        </View>
      </View>
      <KeyboardAccessoryBar keys={keys} />
      <BankPicker
        visible={picking}
        onClose={() => setPicking(false)}
        onSelect={(b) => {
          update({ bank: b });
          setPicking(false);
          setErrors((e) => ({ ...e, bank_required: undefined }));
        }}
      />
    </OnboardingStep>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    form: { paddingTop: 14, gap: 16 },
    field: { gap: 8 },
    label: { fontFamily: fontFamily.semibold, fontSize: 13, color: colors.textMuted },
    input: {
      height: 52,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      paddingHorizontal: 14,
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
    },
    tile: { width: 28, height: 28, borderRadius: radii.sm, alignItems: "center", justifyContent: "center" },
    tileText: { fontFamily: fontFamily.bold, fontSize: fontSize.tab },
    bankName: { flex: 1 },
    inputText: { fontFamily: fontFamily.regular, fontSize: 15, color: colors.text },
    placeholder: { fontFamily: fontFamily.regular, fontSize: 15, color: colors.textMuted },
    chevron: { fontSize: 18, color: colors.textMuted },
    hint: { fontFamily: fontFamily.regular, fontSize: 12, color: colors.textMuted },
    error: { fontFamily: fontFamily.regular, fontSize: 12, color: colors.danger },
    info: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      backgroundColor: colors.primarySoft,
      borderRadius: radii.button,
      paddingVertical: 12,
      paddingHorizontal: 14,
    },
    infoText: {
      flex: 1,
      fontFamily: fontFamily.regular,
      fontSize: fontSize.secondary,
      lineHeight: 19,
      color: colors.primary,
    },
  });
