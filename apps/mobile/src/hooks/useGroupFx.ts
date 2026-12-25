import { useMemo } from "react";

import { useGroupsList } from "@/hooks/useGroupsList";
import { useOwnCurrencies } from "@/hooks/useOwnCurrencies";
import type { Currency } from "@/lib/currency";
import type { GroupFx } from "@/lib/stats/dayPopup";

const EMPTY: ReadonlyMap<string, GroupFx> = new Map();
const NO_OWN: Currency[] = [];

/** Currency and exchange rate of every live group (id → fx), plus the user's own currencies. Local SQLite only. */
export function useGroupFx(enabled = true) {
  const { own } = useOwnCurrencies();
  const query = useGroupsList(enabled);
  const groupFx = useMemo(
    () =>
      query.data
        ? new Map<string, GroupFx>(
            query.data.map((g) => [g.id, { name: g.name, currency: g.currency, rate: g.exchange_rate ?? null }]),
          )
        : EMPTY,
    [query.data],
  );
  return { groupFx, own: own.length > 0 ? own : NO_OWN };
}
