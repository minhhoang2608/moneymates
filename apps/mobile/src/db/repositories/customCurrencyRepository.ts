import { and, asc, eq, isNull, sql } from "drizzle-orm";

import { isBuiltInCurrency, type Currency } from "../../lib/currency/catalog";
import { CustomCurrencyError } from "../../lib/currency/errors";
import { vi } from "../../i18n/vi";
import { DEFAULT_CURRENCY, PREF_KEYS } from "../../lib/preferences/defaults";
import { nowUtc } from "../columns";
import { newId } from "../ids";
import { appSetting, customCurrencies, groups } from "../schema";
import type { AnyDb } from "../seed";
import { createPreferencesRepository } from "./preferencesRepository";

export type CustomCurrencyRow = typeof customCurrencies.$inferSelect;
export type NewCustomCurrency = { code: string; name: string; decimals: number };
export type CustomCurrencyPatch = Partial<NewCustomCurrency>;
export type GroupsUsingCurrency = { count: number; firstGroupName: string | null };

const live = isNull(customCurrencies.deleted_at);

function toCurrency(row: CustomCurrencyRow): Currency {
  return { code: row.code, nameVi: row.name, minorDigits: row.decimals === 2 ? 2 : 0 };
}

function cleanCode(code: string): string {
  const clean = code.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(clean)) throw new CustomCurrencyError("invalid_code");
  return clean;
}

function cleanName(name: string): string {
  const clean = name.trim();
  if (!clean) throw new CustomCurrencyError("invalid_name");
  return clean;
}

function cleanDecimals(decimals: number): 0 | 2 {
  if (decimals !== 0 && decimals !== 2) throw new CustomCurrencyError("invalid_decimals");
  return decimals;
}

/** Writes the default currency inside a sync transaction (same upsert as the app-setting repository). */
function writeDefaultCurrency(tx: any, code: string): void {
  const now = nowUtc();
  const json = JSON.stringify(code);
  tx.insert(appSetting)
    .values({ id: newId(), created_at: now, updated_at: now, key: PREF_KEYS.defaultCurrency, value: json })
    .onConflictDoUpdate({ target: appSetting.key, set: { value: json, updated_at: now, deleted_at: null } })
    .run();
}

export function createCustomCurrencyRepository(db: AnyDb) {
  const preferences = createPreferencesRepository(db);

  async function liveRows(): Promise<CustomCurrencyRow[]> {
    return db.select().from(customCurrencies).where(live).orderBy(asc(customCurrencies.created_at));
  }

  async function groupsUsingCurrency(code: string): Promise<GroupsUsingCurrency> {
    const rows = (await db
      .select({
        count: sql<number>`count(*) over ()`,
        name: groups.name,
      })
      .from(groups)
      .where(and(isNull(groups.deleted_at), eq(groups.currency, code)))
      .orderBy(asc(groups.created_at))
      .limit(1)) as { count: number; name: string }[];
    return { count: rows[0] ? Number(rows[0].count) : 0, firstGroupName: rows[0]?.name ?? null };
  }

  async function assertNoDuplicate(code: string, exceptId?: string): Promise<void> {
    const clash = isBuiltInCurrency(code) || (await liveRows()).some((r) => r.code === code && r.id !== exceptId);
    if (clash) throw new CustomCurrencyError("duplicate", { message: vi.currency.duplicate });
  }

  async function findRow(id: string): Promise<CustomCurrencyRow> {
    const rows = await db
      .select()
      .from(customCurrencies)
      .where(and(eq(customCurrencies.id, id), live));
    if (rows.length === 0) throw new CustomCurrencyError("not_found");
    return rows[0];
  }

  return {
    /** The user's own currencies, oldest first. Never contains built-ins. */
    async list(): Promise<Currency[]> {
      return (await liveRows()).map(toCurrency);
    },

    /** Own currencies with their row ids, for edit and delete screens. */
    async listRows(): Promise<CustomCurrencyRow[]> {
      return liveRows();
    },

    groupsUsingCurrency,

    async addCurrency(input: NewCustomCurrency): Promise<CustomCurrencyRow> {
      const code = cleanCode(input.code);
      const name = cleanName(input.name);
      const decimals = cleanDecimals(input.decimals);
      await assertNoDuplicate(code);
      const now = nowUtc();
      const row: CustomCurrencyRow = {
        id: newId(),
        created_at: now,
        updated_at: now,
        deleted_at: null,
        owner_id: null,
        code,
        name,
        decimals,
      };
      await db.insert(customCurrencies).values(row);
      return row;
    },

    async updateCurrency(id: string, patch: CustomCurrencyPatch): Promise<CustomCurrencyRow> {
      const row = await findRow(id);
      const code = patch.code === undefined ? row.code : cleanCode(patch.code);
      const name = patch.name === undefined ? row.name : cleanName(patch.name);
      const decimals = patch.decimals === undefined ? row.decimals : cleanDecimals(patch.decimals);
      const structural = code !== row.code || decimals !== row.decimals;
      if (structural) {
        const used = await groupsUsingCurrency(row.code);
        if (used.count > 0)
          throw new CustomCurrencyError("in_use", {
            count: used.count,
            firstGroupName: used.firstGroupName ?? undefined,
          });
      }
      if (code !== row.code) await assertNoDuplicate(code, id);
      const wasDefault = code !== row.code && (await preferences.getDefaultCurrency()) === row.code;
      const next = { ...row, code, name, decimals, updated_at: nowUtc() };
      (db as any).transaction((tx: any) => {
        tx.update(customCurrencies)
          .set({ code, name, decimals, updated_at: next.updated_at })
          .where(eq(customCurrencies.id, id))
          .run();
        if (wasDefault) writeDefaultCurrency(tx, code);
      });
      return next;
    },

    async deleteCurrency(id: string): Promise<void> {
      const row = await findRow(id);
      const used = await groupsUsingCurrency(row.code);
      if (used.count > 0)
        throw new CustomCurrencyError("in_use", {
          count: used.count,
          firstGroupName: used.firstGroupName ?? undefined,
        });
      const wasDefault = (await preferences.getDefaultCurrency()) === row.code;
      const now = nowUtc();
      (db as any).transaction((tx: any) => {
        tx.update(customCurrencies).set({ deleted_at: now, updated_at: now }).where(eq(customCurrencies.id, id)).run();
        if (wasDefault) writeDefaultCurrency(tx, DEFAULT_CURRENCY);
      });
    },

    /** Built-in codes can't be edited or deleted. */
    assertEditable(code: string): void {
      if (isBuiltInCurrency(code)) throw new CustomCurrencyError("built_in");
    },
  };
}

export type CustomCurrencyRepository = ReturnType<typeof createCustomCurrencyRepository>;
