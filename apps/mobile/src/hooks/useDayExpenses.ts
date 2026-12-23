import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";

import { useRepositories } from "@/db/RepositoriesProvider";
import { shiftLocalDate } from "@/lib/stats/dayPopup";
import { useExpenseChanges } from "@/stores/expenseChanges";

/** Group expenses of one local day for the Home day popup. Local SQLite only; neighbouring days are prefetched. */
export function useDayExpenses(date: string | null) {
  const repos = useRepositories();
  const queryClient = useQueryClient();
  const version = useExpenseChanges((s) => s.version);

  const names = useQuery({
    queryKey: ["dayNames"],
    queryFn: async () => {
      const [groups, cats] = await Promise.all([repos.groups.listGroups(), repos.categories.listByKind("expense")]);
      return {
        groups: Object.fromEntries(groups.map((g) => [g.id, g.name])) as Record<string, string>,
        categories: Object.fromEntries(cats.map((c) => [c.id, c.name])) as Record<string, string>,
      };
    },
    enabled: date !== null,
    staleTime: 30_000,
  });

  const query = useQuery({
    queryKey: ["dayExpenses", date, version],
    queryFn: () => repos.groupExpenses.getExpensesForDay(date as string),
    enabled: date !== null,
    placeholderData: keepPreviousData,
  });

  useEffect(() => {
    if (!date) return;
    for (const delta of [-1, 1]) {
      const n = shiftLocalDate(date, delta);
      void queryClient.prefetchQuery({
        queryKey: ["dayExpenses", n, version],
        queryFn: () => repos.groupExpenses.getExpensesForDay(n),
        staleTime: 30_000,
      });
    }
  }, [queryClient, repos, date, version]);

  return {
    rows: query.data ?? [],
    loaded: query.data !== undefined && !query.isPlaceholderData,
    groupNames: names.data?.groups ?? {},
    categoryNames: names.data?.categories ?? {},
  };
}
