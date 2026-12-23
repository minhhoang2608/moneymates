import { useQuery } from "@tanstack/react-query";

import { useRepositories } from "@/db/RepositoriesProvider";

/** Invalidate this key after a backup is written. */
export const LAST_BACKUP_AT_KEY = ["backup", "lastBackupAt"] as const;

/** ISO UTC time of the last successful backup, or null when none was made yet. */
export function useLastBackupAt() {
  const { backup } = useRepositories();
  return useQuery({ queryKey: LAST_BACKUP_AT_KEY, queryFn: () => backup.getLastBackupAt() });
}
