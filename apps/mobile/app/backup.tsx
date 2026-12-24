import { useRouter } from "expo-router";
import { useEffect, useRef, useState, type ComponentRef } from "react";
import { ActivityIndicator, Keyboard, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { focusWhenWindowReady } from "@/components/keyboard/focusWhenWindowReady";
import { KeyboardScrollView } from "@/components/keyboard/KeyboardScrollView";
import { BackupReadySheet } from "@/components/backup/BackupReadySheet";
import { RestoreConfirmSheet } from "@/components/backup/RestoreConfirmSheet";
import { GradientFill } from "@/components/GradientButton";
import { PressableScale } from "@/components/PressableScale";
import { useLastBackupAt } from "@/hooks/useLastBackupAt";
import { vi } from "@/i18n/vi";
import { validateBackupPassword, type BackupError, type BackupHeader, type BackupSnapshot } from "@/lib/backup";
import { formatBackupDate } from "@/lib/backup/dates";
import { BackupPickError, BackupSaveError, pickBackupFile } from "@/lib/backup/fileIo";
import { useBackupActions, type PreparedBackup } from "@/lib/backup/useBackupActions";
import { useToast } from "@/stores/toast";
import { fontFamily, fontSize, layout, radii } from "@/theme";
import { useTheme, type Theme } from "@/theme/ThemeProvider";
import { useThemedStyles } from "@/theme/useThemedStyles";

/** Resolves after the next frame was painted, so a state change (the spinner) is on screen before heavy work. */
const nextFrame = () =>
  new Promise<void>((resolve) => {
    const raf = (globalThis as { requestAnimationFrame?: (cb: () => void) => void }).requestAnimationFrame;
    if (raf) raf(() => setTimeout(resolve, 0));
    else setTimeout(resolve, 0);
  });

type Pending = { header: BackupHeader; snapshot: BackupSnapshot };
type Banner = BackupError | "restore_failed" | "create_failed" | "picker_unavailable" | "read_failed";

type RestoreError = Exclude<Banner, "create_failed">;

const bannerText: Record<Banner, string> = {
  wrong_password: vi.backup.wrongPassword,
  damaged: vi.backup.damaged,
  newer_version: vi.backup.newerVersion,
  restore_failed: vi.backup.restoreFailed,
  create_failed: vi.backup.createFailed,
  picker_unavailable: vi.backup.pickerUnavailable,
  read_failed: vi.backup.readFailed,
};

export default function BackupScreen() {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { data: lastAt } = useLastBackupAt();
  const { createBackup, saveBackup, shareBackup, discardBackup, inspect, restore } = useBackupActions();

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState<"create" | "open" | "restore" | null>(null);
  // Only "create_failed" lives in the banner at the top; restore errors show inside the restore card.
  const [banner, setBanner] = useState<"create_failed" | null>(null);
  const [restoreError, setRestoreError] = useState<RestoreError | null>(null);
  // State is stale until the next render, so two quick taps could both pass a `busy` check.
  const busyRef = useRef(false);
  const passwordRef = useRef<ComponentRef<typeof TextInput>>(null);
  const confirmRef = useRef<ComponentRef<typeof TextInput>>(null);
  const restorePwRef = useRef<ComponentRef<typeof TextInput>>(null);
  const scrollRef = useRef<ComponentRef<typeof ScrollView> | null>(null);
  const createY = useRef(0);
  const cardY = useRef(0);
  const unlockY = useRef(0);
  const restoreCardY = useRef(0);
  const restoreFieldY = useRef(0);
  const cancelFocusRef = useRef<(() => void) | null>(null);

  const [picked, setPicked] = useState<Uint8Array | null>(null);
  const [restorePw, setRestorePw] = useState("");
  const [pending, setPending] = useState<Pending | null>(null);

  const [prepared, setPrepared] = useState<PreparedBackup | null>(null);
  const [sheetBusy, setSheetBusy] = useState(false);
  const [sheetError, setSheetError] = useState<string | null>(null);
  // "Saved" is shown inside the sheet: the global toast sits under the Android Modal window.
  const [sheetSaved, setSheetSaved] = useState(false);
  // The cache copy is deleted when the sheet closes and when the screen goes away.
  const preparedRef = useRef<PreparedBackup | null>(null);
  const discardRef = useRef(discardBackup);
  useEffect(() => {
    preparedRef.current = prepared;
    discardRef.current = discardBackup;
  });
  useEffect(
    () => () => {
      if (preparedRef.current) discardRef.current(preparedRef.current);
    },
    [],
  );

  const closeSheet = () => {
    if (sheetBusy) return;
    if (prepared) discardBackup(prepared);
    setPrepared(null);
    setSheetError(null);
    setSheetSaved(false);
  };

  const onSave = async () => {
    if (!prepared || sheetBusy) return;
    setSheetBusy(true);
    setSheetError(null);
    setSheetSaved(false);
    try {
      const res = await saveBackup(prepared);
      if (res === "saved") setSheetSaved(true);
    } catch (e) {
      setSheetError(
        e instanceof BackupSaveError && e.kind === "unavailable" ? vi.backup.saveUnavailable : vi.backup.saveFailed,
      );
    } finally {
      setSheetBusy(false);
    }
  };

  const onShare = async () => {
    if (!prepared || sheetBusy) return;
    setSheetBusy(true);
    setSheetError(null);
    setSheetSaved(false);
    try {
      await shareBackup(prepared);
    } catch {
      setSheetError(vi.backup.saveFailed);
    } finally {
      setSheetBusy(false);
    }
  };

  const check = validateBackupPassword(password, confirm);
  const reason = !touched || check.ok ? null : check.reason === "too_short" ? vi.backup.tooShort : vi.backup.mismatch;

  // After the keyboard (and its spacer) is gone, bring the button with its spinner into view.
  const revealButton = (y: number) => {
    Keyboard.dismiss();
    requestAnimationFrame(() => scrollRef.current?.scrollTo({ y: Math.max(0, y - 120), animated: true }));
  };

  // The keyboard key does what the button does, with the same checks.
  const submitCreate = () => {
    setTouched(true);
    if (!check.ok || busyRef.current) return;
    revealButton(cardY.current + createY.current);
    void onCreate();
  };

  const submitUnlock = () => {
    if (!restorePw || busyRef.current || pending) return;
    revealButton(restoreCardY.current + restoreFieldY.current + unlockY.current);
    void onUnlock();
  };

  // Bring a restore error into view: next to the password field (and keep typing) or at the top of the card.
  const revealRestoreError = (kind: RestoreError) => {
    if (kind === "wrong_password") {
      requestAnimationFrame(() =>
        scrollRef.current?.scrollTo({
          y: Math.max(0, restoreCardY.current + restoreFieldY.current - 12),
          animated: true,
        }),
      );
      cancelFocusRef.current?.();
      cancelFocusRef.current = focusWhenWindowReady(() => restorePwRef.current);
    } else {
      Keyboard.dismiss();
      requestAnimationFrame(() =>
        scrollRef.current?.scrollTo({ y: Math.max(0, restoreCardY.current - 12), animated: true }),
      );
    }
  };

  const showRestoreError = (kind: RestoreError) => {
    setRestoreError(kind);
    revealRestoreError(kind);
  };

  // The picker is still closing when `picked` is set, so wait for the window focus before asking for the keyboard.
  useEffect(() => {
    if (!picked) return;
    const cancel = focusWhenWindowReady(() => restorePwRef.current);
    return cancel;
  }, [picked]);
  useEffect(() => () => cancelFocusRef.current?.(), []);

  const onCreate = async () => {
    if (!check.ok || busyRef.current) return;
    busyRef.current = true;
    setBusy("create");
    setBanner(null);
    try {
      await nextFrame();
      const made = await createBackup(password);
      setPassword("");
      setConfirm("");
      setTouched(false);
      if (made) {
        setSheetError(null);
        setPrepared(made);
      } else {
        useToast.getState().show(vi.backup.created);
      }
    } catch {
      setBanner("create_failed");
    } finally {
      busyRef.current = false;
      setBusy(null);
    }
  };

  const onPick = async () => {
    if (busyRef.current) return;
    setRestoreError(null);
    try {
      const bytes = await pickBackupFile();
      if (bytes) {
        setPicked(bytes);
        setRestorePw("");
      }
    } catch (e) {
      showRestoreError(e instanceof BackupPickError ? e.kind : "read_failed");
    }
  };

  const onUnlock = async () => {
    if (!picked || !restorePw || busyRef.current || pending) return;
    busyRef.current = true;
    setBusy("open");
    setRestoreError(null);
    try {
      await nextFrame();
      const res = await inspect(picked, restorePw);
      if (res.ok) {
        setPending({ header: res.header, snapshot: res.snapshot });
        setRestorePw("");
      } else {
        if (res.error !== "wrong_password") setPicked(null);
        showRestoreError(res.error);
      }
    } catch {
      showRestoreError("damaged");
    } finally {
      busyRef.current = false;
      setBusy(null);
    }
  };

  const onRestore = async () => {
    if (!pending || busyRef.current) return;
    busyRef.current = true;
    setBusy("restore");
    try {
      await nextFrame();
      await restore(pending.snapshot, pending.header.formatVersion);
      setPending(null);
      setPicked(null);
      useToast.getState().show(vi.backup.restored);
    } catch {
      setPending(null);
      showRestoreError("restore_failed");
    } finally {
      busyRef.current = false;
      setBusy(null);
    }
  };

  const cancelRestore = () => {
    setPending(null);
    setPicked(null);
    setRestorePw("");
    setRestoreError(null);
  };

  const errorBox = (kind: RestoreError) => (
    <View
      style={styles.error}
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      testID={`backup-error-${kind}`}
    >
      <Text style={styles.errorText}>{bannerText[kind]}</Text>
    </View>
  );

  const lastDate = lastAt ? formatBackupDate(lastAt) : null;

  return (
    <View style={styles.root} testID="screen-backup">
      <View style={[styles.header, { paddingTop: insets.top, height: 64 + insets.top }]}>
        <PressableScale
          testID="backup-back"
          accessibilityRole="button"
          accessibilityLabel={vi.backup.back}
          onPress={() => router.back()}
          style={styles.iconBtn}
        >
          <Text style={styles.back}>‹</Text>
        </PressableScale>
        <Text style={styles.title}>{vi.backup.title}</Text>
      </View>
      <KeyboardScrollView ref={scrollRef} page contentContainerStyle={styles.body}>
        {banner ? (
          <View style={styles.error} accessibilityRole="alert" testID={`backup-error-${banner}`}>
            <Text style={styles.errorText}>{bannerText[banner]}</Text>
          </View>
        ) : null}

        <View
          testID="backup-card"
          style={styles.card}
          onLayout={(e) => {
            cardY.current = e.nativeEvent.layout.y;
          }}
        >
          <Text style={styles.h2}>{vi.backup.backupHeading}</Text>
          <Text style={styles.muted} testID="backup-last">
            {vi.backup.lastBackup(lastDate)}
          </Text>
          <View style={styles.field}>
            <Text style={styles.muted}>{vi.backup.password}</Text>
            <TextInput
              testID="backup-password"
              ref={passwordRef}
              returnKeyType="next"
              submitBehavior="submit"
              onSubmitEditing={() => confirmRef.current?.focus()}
              accessibilityLabel={vi.backup.password}
              style={styles.input}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              value={password}
              onChangeText={(v) => {
                setPassword(v);
                setTouched(true);
              }}
              placeholderTextColor={colors.textMuted}
            />
          </View>
          <View style={styles.field}>
            <Text style={styles.muted}>{vi.backup.confirmPassword}</Text>
            <TextInput
              testID="backup-password-confirm"
              ref={confirmRef}
              returnKeyType="done"
              submitBehavior="submit"
              onSubmitEditing={submitCreate}
              accessibilityLabel={vi.backup.confirmPassword}
              style={styles.input}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              value={confirm}
              onChangeText={(v) => {
                setConfirm(v);
                setTouched(true);
              }}
              placeholderTextColor={colors.textMuted}
            />
          </View>
          {reason ? (
            <Text style={styles.reason} testID="backup-password-reason">
              {reason}
            </Text>
          ) : null}
          <View style={styles.warning}>
            <Text style={styles.warningText} testID="backup-warning">
              {vi.backup.warning}
            </Text>
          </View>
          <Text style={styles.muted} testID="backup-photo-note">
            {vi.backup.photoNote}
          </Text>
          <PressableScale
            testID="backup-create"
            onLayout={(e) => {
              createY.current = e.nativeEvent.layout.y;
            }}
            accessibilityRole="button"
            accessibilityState={{ disabled: !check.ok || busy !== null }}
            disabled={!check.ok || busy !== null}
            onPress={() => void onCreate()}
            style={[styles.primary, (!check.ok || busy !== null) && styles.disabled]}
          >
            <GradientFill id="backup-grad" />
            {busy === "create" ? (
              <View style={styles.busyRow}>
                <ActivityIndicator color={colors.onPrimary} testID="backup-busy" />
                <Text style={[styles.busyText, { color: colors.onPrimary }]}>{vi.backup.busy}</Text>
              </View>
            ) : (
              <Text style={[styles.primaryText, { color: colors.onPrimary }]}>{vi.backup.create}</Text>
            )}
          </PressableScale>
        </View>

        <View
          testID="restore-card"
          style={styles.card}
          onLayout={(e) => {
            restoreCardY.current = e.nativeEvent.layout.y;
          }}
        >
          <Text style={styles.h2}>{vi.backup.restoreHeading}</Text>
          <Text style={styles.muted}>{vi.backup.restoreHint}</Text>
          {restoreError && !picked ? errorBox(restoreError) : null}
          {picked ? (
            <View
              testID="restore-field"
              style={styles.field}
              onLayout={(e) => {
                restoreFieldY.current = e.nativeEvent.layout.y;
              }}
            >
              <Text style={styles.muted}>{vi.backup.askPassword}</Text>
              {restoreError ? errorBox(restoreError) : null}
              <TextInput
                testID="restore-password"
                ref={restorePwRef}
                returnKeyType="done"
                submitBehavior="submit"
                onSubmitEditing={submitUnlock}
                accessibilityLabel={vi.backup.askPassword}
                style={styles.input}
                secureTextEntry
                autoCapitalize="none"
                autoCorrect={false}
                value={restorePw}
                onChangeText={setRestorePw}
              />
              <PressableScale
                testID="restore-unlock"
                onLayout={(e) => {
                  unlockY.current = e.nativeEvent.layout.y;
                }}
                accessibilityRole="button"
                accessibilityState={{ disabled: !restorePw || busy !== null }}
                disabled={!restorePw || busy !== null}
                onPress={() => void onUnlock()}
                style={[styles.outline, (!restorePw || busy !== null) && styles.disabled]}
              >
                {busy === "open" ? (
                  <View style={styles.busyRow}>
                    <ActivityIndicator color={colors.primary} testID="restore-busy" />
                    <Text style={[styles.busyText, { color: colors.primary }]}>{vi.backup.busy}</Text>
                  </View>
                ) : (
                  <Text style={styles.outlineText}>{vi.backup.unlock}</Text>
                )}
              </PressableScale>
            </View>
          ) : (
            <PressableScale
              testID="restore-pick"
              accessibilityRole="button"
              disabled={busy !== null}
              onPress={() => void onPick()}
              style={styles.outline}
            >
              <Text style={styles.outlineText}>{vi.backup.pick}</Text>
            </PressableScale>
          )}
        </View>
      </KeyboardScrollView>
      <BackupReadySheet
        visible={prepared !== null}
        fileName={prepared?.file.name ?? ""}
        error={sheetError}
        saved={sheetSaved}
        busy={sheetBusy}
        onSave={() => void onSave()}
        onShare={() => void onShare()}
        onClose={closeSheet}
      />
      <RestoreConfirmSheet
        visible={pending !== null}
        date={pending ? formatBackupDate(pending.header.createdAt) : ""}
        groupCount={pending?.header.groupCount ?? 0}
        expenseCount={pending?.header.expenseCount ?? 0}
        onCancel={cancelRestore}
        onConfirm={() => void onRestore()}
        busy={busy === "restore"}
      />
    </View>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.background },
    header: { paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 8 },
    iconBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
    back: { fontSize: 30, color: colors.text },
    title: { flex: 1, fontFamily: fontFamily.semibold, fontSize: fontSize.title, color: colors.text },
    body: { paddingHorizontal: layout.screenPadding, gap: 12, paddingBottom: layout.bottomBarClearance },
    card: {
      backgroundColor: colors.surface,
      borderRadius: radii.card,
      paddingHorizontal: 16,
      paddingVertical: 14,
      gap: 10,
    },
    h2: { fontFamily: fontFamily.semibold, fontSize: 16, color: colors.text },
    muted: { fontFamily: fontFamily.regular, fontSize: fontSize.secondary, lineHeight: 19, color: colors.textMuted },
    field: { gap: 6 },
    input: {
      height: 48,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      paddingHorizontal: 14,
      fontFamily: fontFamily.regular,
      fontSize: 16,
      color: colors.text,
    },
    reason: { fontFamily: fontFamily.regular, fontSize: fontSize.secondary, color: colors.danger },
    warning: { backgroundColor: colors.warningBg, borderRadius: 12, paddingVertical: 10, paddingHorizontal: 12 },
    warningText: {
      fontFamily: fontFamily.regular,
      fontSize: fontSize.secondary,
      lineHeight: 19,
      color: colors.warningText,
    },
    error: { backgroundColor: colors.warningBg, borderRadius: 12, paddingVertical: 10, paddingHorizontal: 12 },
    errorText: { fontFamily: fontFamily.semibold, fontSize: fontSize.secondary, color: colors.danger },
    primary: { height: 52, borderRadius: 14, overflow: "hidden", alignItems: "center", justifyContent: "center" },
    primaryText: { fontFamily: fontFamily.semibold, fontSize: fontSize.row },
    disabled: { opacity: 0.5 },
    busyRow: { flexDirection: "row", alignItems: "center", gap: 8 },
    busyText: { fontFamily: fontFamily.semibold, fontSize: fontSize.row },
    outline: {
      height: 52,
      borderRadius: 14,
      borderWidth: 1.5,
      borderColor: colors.primary,
      backgroundColor: colors.surface,
      alignItems: "center",
      justifyContent: "center",
    },
    outlineText: { fontFamily: fontFamily.semibold, fontSize: fontSize.row, color: colors.primary },
  });
