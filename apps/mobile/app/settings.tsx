import { usePayApps } from "@/api/bankApps";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Constants from "expo-constants";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { PillSwitch } from "@/components/PillSwitch";
import { PressableScale } from "@/components/PressableScale";

import { DefaultBankSuggestion } from "@/components/settings/DefaultBankSuggestion";
import { useRepositories } from "@/db/RepositoriesProvider";
import { useOwnCurrencies } from "@/hooks/useOwnCurrencies";
import { useEnabledPayApps } from "@/hooks/useEnabledPayApps";
import { vi } from "@/i18n/vi";
import { getAppLockAuth } from "@/lib/appLock/auth";
import { suggestDefaultApp } from "@/lib/payConfirm/defaultSuggestion";
import { CurrencyPicker } from "@/components/currency/CurrencyPicker";
import { SheetPicker } from "@/components/transaction/SheetPicker";
import { DEFAULT_NON_AUTOFILL_MODE, PREF_KEYS, type NonAutofillMode } from "@/lib/preferences/defaults";
import { useLastBackupAt } from "@/hooks/useLastBackupAt";
import { formatBackupShort } from "@/lib/backup/dates";
import { useAppLock } from "@/stores/appLock";
import { formatVersion } from "@/lib/version";
import { THEME_PREFERENCES, type ThemePreference } from "@/theme/preference";
import { fontFamily, fontSize, layout, radii } from "@/theme";
import { useTheme, type Theme } from "@/theme/ThemeProvider";
import { useThemedStyles } from "@/theme/useThemedStyles";

export default function SettingsScreen() {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const payApps = usePayApps();
  const theme = useTheme();
  const themeLabel: Record<ThemePreference, string> = {
    light: vi.settings.themeLight,
    dark: vi.settings.themeDark,
    auto: vi.settings.themeAuto,
  };
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { preferences, appSettings, bankAccounts, handOffMemory } = useRepositories();
  const ownCurrencies = useOwnCurrencies();
  const { enabled, reorder, reload } = useEnabledPayApps();
  const { data: lastBackupAt } = useLastBackupAt();
  const [currency, setCurrency] = useState("VND");
  const [currencySheet, setCurrencySheet] = useState(false);
  const [alertOn, setAlertOn] = useState(true);
  const [lockOn, setLockOn] = useState(false);
  const [lockAvailable, setLockAvailable] = useState(true);
  const [lockBusy, setLockBusy] = useState(false);
  const [recent, setRecent] = useState<string[]>([]);
  const [accountBins, setAccountBins] = useState<string[]>([]);
  const [dismissed, setDismissed] = useState(true);
  const [nonAutofill, setNonAutofill] = useState<NonAutofillMode>(DEFAULT_NON_AUTOFILL_MODE);
  const [modeOpen, setModeOpen] = useState(false);
  const modeLabel = (m: NonAutofillMode) =>
    m === "no_image" ? vi.settings.nonAutofillNoImage : vi.settings.nonAutofillQrImage;

  const onLockChange = async (v: boolean) => {
    if (!v) {
      setLockOn(false);
      await preferences.setAppLockEnabled(false);
      useAppLock.getState().setEnabled(false);
      return;
    }
    setLockOn(true);
    setLockBusy(true);
    try {
      let ok = false;
      try {
        const auth = getAppLockAuth();
        if (await auth.isLockAvailable()) {
          ok = (await auth.authenticate()).ok;
        } else {
          setLockAvailable(false);
        }
      } catch {
        ok = false;
      }
      if (ok) {
        await preferences.setAppLockEnabled(true);
        useAppLock.getState().setEnabled(true);
      } else {
        setLockOn(false);
      }
    } finally {
      setLockBusy(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      void reload().catch(() => {});
      (async () => {
        const [c, a, l, avail, rec, accounts, dis, mode] = await Promise.all([
          preferences.getDefaultCurrency(),
          preferences.getAlertOverLastMonth(),
          preferences.getAppLockEnabled(),
          getAppLockAuth()
            .isLockAvailable()
            .catch(() => false),
          appSettings.get<string[]>(PREF_KEYS.recentPayApps),
          bankAccounts.listAccounts(),
          handOffMemory.getDefaultSuggestionDismissed(),
          preferences.getNonAutofillMode(),
        ]);
        if (!alive) return;
        setCurrency(c);
        setAlertOn(a);
        setLockOn(l);
        setLockAvailable(avail);
        setRecent(Array.isArray(rec) ? rec : []);
        setAccountBins(accounts.map((x) => x.bank_bin));
        setDismissed(dis);
        setNonAutofill(mode);
      })();
      return () => {
        alive = false;
      };
    }, [reload, preferences, appSettings, bankAccounts, handOffMemory]),
  );

  const suggestedId = suggestDefaultApp({ order: enabled, recent, accountBins, dismissed });
  const suggested = payApps.find((a) => a.id === suggestedId);

  const version = formatVersion(Constants.expoConfig?.version ?? "", Constants.expoConfig?.extra?.buildSha);

  return (
    <View style={styles.root} testID="screen-settings">
      <View testID="settings-header" style={[styles.header, { paddingTop: insets.top, height: 64 + insets.top }]}>
        <PressableScale
          testID="settings-back"
          accessibilityRole="button"
          accessibilityLabel={vi.settings.back}
          onPress={() => router.back()}
          style={styles.iconBtn}
        >
          <Text style={styles.back}>‹</Text>
        </PressableScale>
        <Text style={styles.title}>{vi.settings.title}</Text>
      </View>
      <ScrollView testID="settings-scroll" contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <Text style={[styles.section, { color: theme.colors.textMuted }]}>{vi.settings.appearance}</Text>
        <View style={[styles.card, styles.themeCard, { backgroundColor: theme.colors.surface }]}>
          <View
            accessibilityRole="radiogroup"
            style={[styles.segment, { backgroundColor: theme.colors.segmentBg }]}
            testID="settings-theme"
          >
            {THEME_PREFERENCES.map((p) => {
              const checked = theme.preference === p;
              return (
                <PressableScale
                  key={p}
                  testID={`settings-theme-${p}`}
                  accessibilityRole="radio"
                  accessibilityLabel={themeLabel[p]}
                  accessibilityState={{ checked }}
                  onPress={() => theme.setPreference(p)}
                  style={[styles.segmentItem, checked && { backgroundColor: theme.colors.surface }]}
                >
                  <Text
                    style={[styles.segmentText, { color: checked ? theme.colors.primary : theme.colors.textMuted }]}
                  >
                    {themeLabel[p]}
                  </Text>
                </PressableScale>
              );
            })}
          </View>
          <Text style={[styles.hint, { color: theme.colors.textMuted }]}>{vi.settings.themeAutoHint}</Text>
        </View>

        <Text style={[styles.section, styles.sectionGap]}>{vi.settings.paymentHeading}</Text>
        {suggested ? (
          <DefaultBankSuggestion
            appName={suggested.name}
            onAccept={() => {
              void reorder([suggested.id, ...enabled.filter((id) => id !== suggested.id)]);
            }}
            onDismiss={() => {
              setDismissed(true);
              void handOffMemory.dismissDefaultSuggestion();
            }}
          />
        ) : null}
        <View style={styles.card}>
          <PressableScale
            testID="settings-payment-apps-row"
            accessibilityRole="button"
            onPress={() => router.push("/payment-apps")}
            style={[styles.row, styles.divider]}
          >
            <Text style={styles.label}>{vi.settings.paymentAppsRow}</Text>
            <Text style={styles.value}>{vi.settings.enabledCount(enabled.length)}</Text>
          </PressableScale>
          <PressableScale
            testID="settings-non-autofill-row"
            accessibilityRole="button"
            onPress={() => setModeOpen(true)}
            style={styles.row}
          >
            <View style={styles.flex}>
              <Text style={styles.label}>{vi.settings.nonAutofillRow}</Text>
              <Text style={styles.hint}>{vi.settings.nonAutofillHint}</Text>
            </View>
            <Text style={styles.value} testID="settings-non-autofill-value">
              {`${modeLabel(nonAutofill)} ›`}
            </Text>
          </PressableScale>
        </View>

        <Text testID="settings-general-heading" style={[styles.section, styles.sectionGap]}>
          {vi.settings.general}
        </Text>
        <View style={styles.card}>
          <PressableScale
            testID="settings-backup-row"
            accessibilityRole="button"
            onPress={() => router.push("/backup")}
            style={[styles.row, styles.divider]}
          >
            <Text style={styles.label}>{vi.backup.settingsRow}</Text>
            <Text style={styles.value} testID="settings-backup-value">
              {lastBackupAt ? `${formatBackupShort(lastBackupAt)} ›` : "›"}
            </Text>
          </PressableScale>
          <PressableScale
            testID="settings-currency"
            accessibilityRole="button"
            onPress={() => setCurrencySheet(true)}
            style={[styles.row, styles.divider]}
          >
            <Text style={styles.label}>{vi.settings.currency}</Text>
            <Text style={styles.value} testID="settings-currency-value">{`${currency} ›`}</Text>
          </PressableScale>
          <View style={[styles.row, styles.divider]}>
            <View style={styles.flex}>
              <Text style={styles.label}>{vi.settings.alert}</Text>
              <Text style={styles.hint}>{vi.settings.alertHint}</Text>
            </View>
            <PillSwitch
              testID="settings-alert-toggle"
              accessibilityLabel={vi.settings.alert}
              value={alertOn}
              onValueChange={(v) => {
                setAlertOn(v);
                void preferences.setAlertOverLastMonth(v);
              }}
            />
          </View>
          <View style={styles.row}>
            <View style={styles.flex}>
              <Text style={styles.label}>{vi.settings.appLock}</Text>
              {!lockAvailable ? (
                <Text style={styles.hint} testID="settings-applock-unavailable">
                  {vi.settings.appLockUnavailable}
                </Text>
              ) : null}
            </View>
            <PillSwitch
              testID="settings-applock-toggle"
              accessibilityLabel={vi.settings.appLock}
              value={lockOn}
              disabled={!lockAvailable || lockBusy}
              onValueChange={(v) => void onLockChange(v)}
            />
          </View>
        </View>

        <Text style={styles.footer} testID="settings-footer">
          {`${vi.settings.footer} ${version}`}
        </Text>
      </ScrollView>
      <CurrencyPicker
        visible={currencySheet}
        title={vi.currency.pickerTitleDefault}
        selected={currency}
        defaultCode={currency}
        ownCurrencies={ownCurrencies.own}
        onAdd={ownCurrencies.add}
        onLoadEdit={ownCurrencies.loadEdit}
        onUpdate={ownCurrencies.update}
        onDelete={ownCurrencies.remove}
        onChanged={() => void preferences.getDefaultCurrency().then(setCurrency)}
        onSelect={(code) => {
          setCurrency(code);
          setCurrencySheet(false);
          void preferences.setDefaultCurrency(code);
        }}
        onClose={() => setCurrencySheet(false)}
      />
      <SheetPicker
        visible={modeOpen}
        title={vi.settings.nonAutofillRow}
        options={(["qr_image", "no_image"] as const).map((m) => ({
          key: m,
          label: modeLabel(m),
          testID: `non-autofill-option-${m}`,
        }))}
        selectedKey={nonAutofill}
        onSelect={(k) => {
          const mode = k as NonAutofillMode;
          setNonAutofill(mode);
          setModeOpen(false);
          void preferences.setNonAutofillMode(mode);
        }}
        onClose={() => setModeOpen(false)}
      />
    </View>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.background },
    header: { height: 64, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 8 },
    iconBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
    back: { fontSize: 30, color: colors.text },
    title: { flex: 1, fontFamily: fontFamily.semibold, fontSize: fontSize.title, color: colors.text },
    body: { paddingHorizontal: layout.screenPadding, gap: 10, paddingBottom: layout.bottomBarClearance },
    section: { fontFamily: fontFamily.semibold, fontSize: fontSize.secondary, color: colors.textMuted },
    sectionGap: { marginTop: 8 },
    card: { backgroundColor: colors.surface, borderRadius: radii.card, paddingHorizontal: 16 },
    themeCard: { paddingVertical: 12, gap: 8 },
    segment: { flexDirection: "row", borderRadius: 12, padding: 3 },
    segmentItem: { flex: 1, minHeight: 44, borderRadius: 10, alignItems: "center", justifyContent: "center" },
    segmentText: { fontFamily: fontFamily.semibold, fontSize: fontSize.body },
    divider: { borderBottomWidth: 1, borderBottomColor: colors.divider },
    row: { minHeight: 52, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
    flex: { flex: 1 },
    label: { fontFamily: fontFamily.regular, fontSize: fontSize.body, color: colors.text },
    value: { fontFamily: fontFamily.regular, fontSize: fontSize.secondary, color: colors.textMuted },
    hint: { fontFamily: fontFamily.regular, fontSize: fontSize.caption, color: colors.textMuted },
    footer: {
      textAlign: "center",
      paddingTop: 8,
      fontFamily: fontFamily.regular,
      fontSize: fontSize.caption,
      color: colors.textMuted,
    },
  });
