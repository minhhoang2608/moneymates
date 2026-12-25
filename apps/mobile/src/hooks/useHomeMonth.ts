import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";

import { useRepositories } from "@/db/RepositoriesProvider";
import { shiftMonth, type YearMonth } from "@/lib/stats/calendarGrid";
import { loadHomeMonth } from "@/lib/stats/loadHomeMonth";
import { useDataVersion } from "@/stores/dataVersion";
import { useExpenseChanges } from "@/stores/expenseChanges";

const KEY = "home-month";
/** Keeps the neighbouring months out of the way of the month that was just picked and its fade. */
export const PREFETCH_DELAY_MS = 300;

/**
 * Home calendar data for one month, from local SQLite only (never the network). The previous data stays on
 * screen while a month loads, the neighbouring months are prefetched once it is shown, and a screen focus refreshes
 * everything.
 */
export function useHomeMonth({ year, month }: YearMonth) {
  const repos = useRepositories();
  const queryClient = useQueryClient();
  const fetchMonth = useCallback(
    (y: number, m: number) =>
      // "Còn được nhận" reads every expense but no month: it is read again only after an invalidation of KEY.
      loadHomeMonth(
        repos,
        y,
        m,
        () =>
          queryClient.fetchQuery({
            queryKey: [KEY, "receivable"],
            queryFn: () => repos.settlements.totalReceivable(),
            staleTime: Infinity,
          }),
        // Read once with "Còn được nhận" (the key extends it, so it is invalidated with it).
        () =>
          queryClient.fetchQuery({
            queryKey: [KEY, "receivable", "unconverted"],
            queryFn: () => repos.settlements.unconvertedBalances(),
            staleTime: Infinity,
          }),
      ),
    [repos, queryClient],
  );

  // The receivable must never outlive a mount. This runs before the first month fetch (effects would start that
  // fetch first and reuse the old amount), and only marks the entry stale without refetching.
  useState(() => {
    void queryClient.invalidateQueries({ queryKey: [KEY, "receivable"], refetchType: "none" });
  });

  const query = useQuery({
    queryKey: [KEY, year, month],
    queryFn: () => fetchMonth(year, month),
    placeholderData: keepPreviousData,
  });

  const shown = query.data !== undefined && !query.isPlaceholderData;
  useEffect(() => {
    if (!shown) return;
    const timer = setTimeout(() => {
      for (const delta of [-1, 1]) {
        const n = shiftMonth({ year, month }, delta);
        void queryClient.prefetchQuery({
          queryKey: [KEY, n.year, n.month],
          queryFn: () => fetchMonth(n.year, n.month),
          staleTime: 30_000,
        });
      }
    }, PREFETCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [queryClient, fetchMonth, year, month, shown]);

  // Mate saves while this screen stays focused under the popup.
  const version = useExpenseChanges((s) => s.version);
  const seen = useRef(version);
  useEffect(() => {
    if (seen.current === version) return;
    seen.current = version;
    void queryClient.invalidateQueries({ queryKey: [KEY] });
    void queryClient.invalidateQueries({ queryKey: ["home-year"] });
  }, [queryClient, version]);

  // Any repository write (payments, expenses, groups, rates) bumps the data version. Coming back to the screen
  // with the same version re-queries nothing.
  const dataVersion = useDataVersion((s) => s.version);
  const loadedVersion = useRef(dataVersion);
  const refresh = useCallback(() => {
    if (loadedVersion.current === dataVersion) return;
    loadedVersion.current = dataVersion;
    void queryClient.invalidateQueries({ queryKey: [KEY] });
    void queryClient.invalidateQueries({ queryKey: ["home-year"] });
  }, [queryClient, dataVersion]);
  useFocusEffect(refresh);

  return query;
}

/** My share per month of a year, for the month picker tiles. Only runs while the picker is open. */
export function useHomeYearTotals(year: number, enabled: boolean) {
  const repos = useRepositories();
  return useQuery({
    queryKey: ["home-year", year],
    queryFn: () => repos.groupExpenses.getYearMonthTotals(year),
    enabled,
  });
}
