import { useQueryClient } from "@tanstack/react-query";
import Constants from "expo-constants";
import { useCallback } from "react";
import { Platform } from "react-native";

import { useRepositories } from "@/db/RepositoriesProvider";
import { LAST_BACKUP_AT_KEY } from "@/hooks/useLastBackupAt";
import { useAppLock } from "@/stores/appLock";
import { useExpenseChanges } from "@/stores/expenseChanges";
import { useGroupsVersion } from "@/stores/groupsVersion";
import { useThemeStore } from "@/stores/theme";

import { buildBackup, readBackup, type BackupSnapshot, type BuildOptions, type ReadBackupResult } from "./index";
import {
  deleteCachedBackup,
  saveCachedBackup,
  shareBackupFile,
  shareCachedBackup,
  writeBackupCache,
  type CachedBackup,
} from "./fileIo";

/** A backup file in the cache, waiting for the user to save or share it (Android). */
export type PreparedBackup = { file: CachedBackup; createdAt: Date };

/** Test hook: lets tests lower the PBKDF2 cost. */
export const kdfOverride: { iterations?: number } = {};

/** The password is only ever a function argument here: it is never passed to a repository or store. */
export function useBackupActions() {
  const { backup, preferences } = useRepositories();
  const queryClient = useQueryClient();

  const record = useCallback(
    async (at: Date) => {
      await backup.recordBackup(at.toISOString());
      await queryClient.invalidateQueries({ queryKey: LAST_BACKUP_AT_KEY });
    },
    [backup, queryClient],
  );

  /** Android: returns the cached file for the "ready" sheet. iOS: shares right away and returns null. */
  const createBackup = useCallback(
    async (password: string): Promise<PreparedBackup | null> => {
      const now = new Date();
      const snapshot = await backup.exportSnapshot();
      const opts: BuildOptions = { appVersion: Constants.expoConfig?.version ?? "0.0.0", ...kdfOverride };
      const bytes = await buildBackup(snapshot, password, now, opts);
      if (Platform.OS !== "android") {
        await shareBackupFile(bytes, now);
        await record(now);
        return null;
      }
      return { file: writeBackupCache(bytes, now), createdAt: now };
    },
    [backup, record],
  );

  /** Records "Lần gần nhất" only after the file was saved. Cancel records nothing. */
  const saveBackup = useCallback(
    async (p: PreparedBackup): Promise<"saved" | "cancelled"> => {
      const res = await saveCachedBackup(p.file);
      if (res === "saved") await record(p.createdAt);
      return res;
    },
    [record],
  );

  /** Records after the share sheet opened (it resolves when the sheet is dismissed). */
  const shareBackup = useCallback(
    async (p: PreparedBackup): Promise<void> => {
      await shareCachedBackup(p.file);
      await record(p.createdAt);
    },
    [record],
  );

  const discardBackup = useCallback((p: PreparedBackup) => deleteCachedBackup(p.file), []);

  const inspect = useCallback((bytes: Uint8Array, password: string): Promise<ReadBackupResult> => {
    return readBackup(bytes, password);
  }, []);

  const restore = useCallback(
    async (snapshot: BackupSnapshot, formatVersion: number): Promise<void> => {
      const steps: Record<string, number> = {};
      await backup.restoreSnapshot(snapshot, formatVersion, {
        onStep: (step, ms) => {
          steps[step] = ms;
        },
      });
      // Timings only (step names and ms), readable from a release build with `adb logcat -s ReactNativeJS`.
      console.info("[backup] restore", steps);
      useGroupsVersion.getState().bump();
      useExpenseChanges.getState().bump();
      // A restore replaces app_setting, so the stores that cache settings are reloaded from it.
      // Enabling app lock does not lock the current session; disabling unlocks.
      const [theme, lockEnabled] = await Promise.all([
        preferences.getThemePreference().catch(() => null),
        preferences.getAppLockEnabled().catch(() => null),
      ]);
      if (theme) useThemeStore.getState().hydrate(theme);
      if (lockEnabled !== null) useAppLock.getState().setEnabled(lockEnabled);
      await queryClient.resetQueries();
    },
    [backup, preferences, queryClient],
  );

  return { createBackup, saveBackup, shareBackup, discardBackup, inspect, restore };
}
