import { useCallback, useEffect, useState } from "react";

import { useRepositories } from "@/db/RepositoriesProvider";
import type {
  CustomCurrencyPatch,
  CustomCurrencyRow,
  GroupsUsingCurrency,
  NewCustomCurrency,
} from "@/db/repositories/customCurrencyRepository";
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

  /** The row and group usage of an own currency, for the edit screen. */
  const loadEdit = useCallback(
    async (code: string): Promise<{ row: CustomCurrencyRow; usage: GroupsUsingCurrency } | null> => {
      const row = (await customCurrencies.listRows()).find((r) => r.code === code);
      if (!row) return null;
      return { row, usage: await customCurrencies.groupsUsingCurrency(code) };
    },
    [customCurrencies],
  );

  /** Saves an edit and returns the (possibly renamed) code. */
  const update = useCallback(
    async (id: string, patch: CustomCurrencyPatch): Promise<string> => {
      const row = await customCurrencies.updateCurrency(id, patch);
      await refresh();
      return row.code;
    },
    [customCurrencies, refresh],
  );

  const remove = useCallback(
    async (id: string): Promise<void> => {
      await customCurrencies.deleteCurrency(id);
      await refresh();
    },
    [customCurrencies, refresh],
  );

  return { own, add, refresh, loadEdit, update, remove };
}
