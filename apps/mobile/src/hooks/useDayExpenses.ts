import { keepPreviousData, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useEffect, useMemo } from "react";

import { vi } from "@/i18n/vi";
import { repoScope } from "@/db/trackWrites";
import { useRepositories, type Repositories } from "@/db/RepositoriesProvider";
import { useGroupFx } from "@/hooks/useGroupFx";
import { useGroupsList } from "@/hooks/useGroupsList";
import { shiftLocalDate } from "@/lib/stats/dayPopup";
import { useDataVersion } from "@/stores/dataVersion";
import { useExpenseChanges } from "@/stores/expenseChanges";

/** Warms one day for the popup (today's, after Home's first paint). */
export function prefetchDay(queryClient: QueryClient, repos: Repositories, date: string, version: number) {
  return queryClient.prefetchQuery({
    queryKey: ["dayExpenses", repoScope(repos), date, version],
    queryFn: () => repos.groupExpenses.getExpensesForDay(date),
    staleTime: 30_000,
  });
}

/** Group expenses of one local day for the Home day popup. Local SQLite only; neighbouring days are prefetched. */
export function useDayExpenses(date: string | null) {
  const repos = useRepositories();
  const queryClient = useQueryClient();
  const dataVersion = useDataVersion((s) => s.version);
  const version = useExpenseChanges((s) => s.version) + dataVersion; // both only grow
  const { groupFx, own } = useGroupFx(date !== null);

  const groupsList = useGroupsList(date !== null);
  const cats = useQuery({
    queryKey: ["dayCategories", repoScope(repos), dataVersion],
    queryFn: () => repos.categories.listByKind("expense"),
    enabled: date !== null,
    staleTime: 30_000,
  });
  const names = useMemo(() => {
    const groups = groupsList.data;
    const categories = cats.data;
    if (!groups || !categories) return undefined;
    const cs = categories;
    {
      return {
        groups: Object.fromEntries(groups.map((g) => [g.id, g.name])) as Record<string, string>,
        categories: Object.fromEntries(cs.map((c) => [c.id, c.name])) as Record<string, string>,
        categoryTiles: Object.fromEntries(cs.map((c) => [c.id, { icon: c.icon, color: c.color }])) as Record<
          string,
          { icon: string; color: string }
        >,
        payers: Object.fromEntries(
          groups.flatMap((g) => g.members.map((m) => [m.id, m.isMe ? vi.groups.me : m.displayName])),
        ) as Record<string, string>,
      };
    }
  }, [groupsList.data, cats.data]);

  const query = useQuery({
    queryKey: ["dayExpenses", repoScope(repos), date, version],
    queryFn: () => repos.groupExpenses.getExpensesForDay(date as string),
    enabled: date !== null,
    staleTime: 30_000, // the key carries both data versions, so a write reads again and nothing else does
    placeholderData: keepPreviousData,
  });

  useEffect(() => {
    if (!date) return;
    for (const delta of [-1, 1]) {
      const n = shiftLocalDate(date, delta);
      void queryClient.prefetchQuery({
        queryKey: ["dayExpenses", repoScope(repos), n, version],
        queryFn: () => repos.groupExpenses.getExpensesForDay(n),
        staleTime: 30_000,
      });
    }
  }, [queryClient, repos, date, version]);

  return {
    rows: query.data ?? [],
    loaded: query.data !== undefined && !query.isPlaceholderData,
    groupNames: names?.groups ?? {},
    categoryNames: names?.categories ?? {},
    categoryTiles: names?.categoryTiles ?? {},
    payers: names?.payers ?? {},
    groupFx,
    own,
  };
}
