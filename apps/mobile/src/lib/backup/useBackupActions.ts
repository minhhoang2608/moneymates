import { useQueryClient } from "@tanstack/react-query";
import Constants from "expo-constants";
import { useCallback } from "react";

import { useRepositories } from "@/db/RepositoriesProvider";
import { LAST_BACKUP_AT_KEY } from "@/hooks/useLastBackupAt";
import { useAppLock } from "@/stores/appLock";
import { useExpenseChanges } from "@/stores/expenseChanges";
import { useGroupsVersion } from "@/stores/groupsVersion";
import { useThemeStore } from "@/stores/theme";

import { buildBackup, readBackup, type BackupSnapshot, type BuildOptions, type ReadBackupResult } from "./index";
import { shareBackupFile } from "./fileIo";

/** Test hook: lets tests lower the PBKDF2 cost. */
export const kdfOverride: { iterations?: number } = {};

/** The password is only ever a function argument here: it is never passed to a repository or store. */
export function useBackupActions() {
  const { backup, preferences } = useRepositories();
  const queryClient = useQueryClient();

  const createBackup = useCallback(
    async (password: string): Promise<void> => {
      const now = new Date();
      const snapshot = await backup.exportSnapshot();
      const opts: BuildOptions = { appVersion: Constants.expoConfig?.version ?? "0.0.0", ...kdfOverride };
      const bytes = await buildBackup(snapshot, password, now, opts);
      await shareBackupFile(bytes, now);
      await backup.recordBackup(now.toISOString());
      await queryClient.invalidateQueries({ queryKey: LAST_BACKUP_AT_KEY });
    },
    [backup, queryClient],
  );

  const inspect = useCallback((bytes: Uint8Array, password: string): Promise<ReadBackupResult> => {
    return readBackup(bytes, password);
  }, []);

  const restore = useCallback(
    async (snapshot: BackupSnapshot, formatVersion: number): Promise<void> => {
      await backup.restoreSnapshot(snapshot, formatVersion);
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

  return { createBackup, inspect, restore };
}
