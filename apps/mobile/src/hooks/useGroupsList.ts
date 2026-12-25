import { useQuery, type QueryClient } from "@tanstack/react-query";

import type { Repositories } from "@/db/RepositoriesProvider";
import { repoScope } from "@/db/trackWrites";
import { useRepositories } from "@/db/RepositoriesProvider";
import { useDataVersion } from "@/stores/dataVersion";
import { useExpenseChanges } from "@/stores/expenseChanges";

export const groupsListKey = (scope: number, dataVersion: number, changes: number) =>
  ["groups", scope, dataVersion, changes] as const;

/** Prefetches the live group list that the day popup names and the group fx both read, so it is read once. */
export function prefetchGroupsList(
  queryClient: QueryClient,
  repos: Repositories,
  dataVersion: number,
  changes: number,
) {
  return queryClient.prefetchQuery({
    queryKey: groupsListKey(repoScope(repos), dataVersion, changes),
    queryFn: () => repos.groups.listGroups(),
    staleTime: 30_000,
  });
}

/** One shared `listGroups()` read, keyed by the data version so a write refreshes it and nothing else does. */
export function useGroupsList(enabled = true) {
  const repos = useRepositories();
  const dataVersion = useDataVersion((s) => s.version);
  const changes = useExpenseChanges((s) => s.version);
  return useQuery({
    queryKey: groupsListKey(repoScope(repos), dataVersion, changes),
    queryFn: () => repos.groups.listGroups(),
    enabled,
    staleTime: 30_000,
  });
}
