import { useCallback, useEffect, useState } from "react";

import { useRepositories } from "@/db/RepositoriesProvider";
import type { NewCustomCurrency } from "@/db/repositories/customCurrencyRepository";
import type { Currency } from "@/lib/currency";

/** The user's own currencies (from the local database) and a way to add one. */
export function useOwnCurrencies() {
  const { customCurrencies } = useRepositories();
  const [own, setOwn] = useState<Currency[]>([]);

  const refresh = useCallback(async () => {
    setOwn(await customCurrencies.list());
  }, [customCurrencies]);

  useEffect(() => {
    let alive = true;
    customCurrencies
      .list()
      .then((list) => alive && setOwn(list))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [customCurrencies]);

  /** Saves a currency and returns its code. Throws `CustomCurrencyError` (for example "duplicate"). */
  const add = useCallback(
    async (input: NewCustomCurrency): Promise<string> => {
      const row = await customCurrencies.addCurrency(input);
      await refresh();
      return row.code;
    },
    [customCurrencies, refresh],
  );

  return { own, add, refresh };
}
