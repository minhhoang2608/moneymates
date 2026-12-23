import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef } from "react";

import { useRepositories } from "@/db/RepositoriesProvider";
import { shiftMonth, type YearMonth } from "@/lib/stats/calendarGrid";
import { loadHomeMonth } from "@/lib/stats/loadHomeMonth";
import { useExpenseChanges } from "@/stores/expenseChanges";

const KEY = "home-month";

/**
 * Home calendar data for one month, from local SQLite only (never the network). The previous data stays on
 * screen while a month loads, the neighbouring months are prefetched, and a screen focus refreshes everything.
 */
export function useHomeMonth({ year, month }: YearMonth) {
  const repos = useRepositories();
  const queryClient = useQueryClient();
  const fetchMonth = useCallback((y: number, m: number) => loadHomeMonth(repos, y, m), [repos]);

  const query = useQuery({
    queryKey: [KEY, year, month],
    queryFn: () => fetchMonth(year, month),
    placeholderData: keepPreviousData,
  });

  useEffect(() => {
    for (const delta of [-1, 1]) {
      const n = shiftMonth({ year, month }, delta);
      void queryClient.prefetchQuery({
        queryKey: [KEY, n.year, n.month],
        queryFn: () => fetchMonth(n.year, n.month),
        staleTime: 30_000,
      });
    }
  }, [queryClient, fetchMonth, year, month]);

  // Mate saves while this screen stays focused under the popup.
  const version = useExpenseChanges((s) => s.version);
  const seen = useRef(version);
  useEffect(() => {
    if (seen.current === version) return;
    seen.current = version;
    void queryClient.invalidateQueries({ queryKey: [KEY] });
    void queryClient.invalidateQueries({ queryKey: ["home-year"] });
  }, [queryClient, version]);

  const firstFocus = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (firstFocus.current) {
        firstFocus.current = false;
        return;
      }
      void queryClient.invalidateQueries({ queryKey: [KEY] });
      void queryClient.invalidateQueries({ queryKey: ["home-year"] });
    }, [queryClient]),
  );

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
