import { useQuery } from "@tanstack/react-query";

import { useRepositories } from "@/db/RepositoriesProvider";
import { useOwnCurrencies } from "@/hooks/useOwnCurrencies";
import type { Currency } from "@/lib/currency";
import type { GroupFx } from "@/lib/stats/dayPopup";
import { useExpenseChanges } from "@/stores/expenseChanges";

const EMPTY: ReadonlyMap<string, GroupFx> = new Map();
const NO_OWN: Currency[] = [];

/** Currency and exchange rate of every live group (id → fx), plus the user's own currencies. Local SQLite only. */
export function useGroupFx(enabled = true) {
  const repos = useRepositories();
  const version = useExpenseChanges((s) => s.version);
  const { own } = useOwnCurrencies();
  const query = useQuery({
    queryKey: ["groupFx", version],
    queryFn: async () => {
      const groups = await repos.groups.listGroups();
      return new Map<string, GroupFx>(
        groups.map((g) => [g.id, { name: g.name, currency: g.currency, rate: g.exchange_rate ?? null }]),
      );
    },
    enabled,
    staleTime: 30_000,
  });
  return { groupFx: query.data ?? EMPTY, own: own.length > 0 ? own : NO_OWN };
}
