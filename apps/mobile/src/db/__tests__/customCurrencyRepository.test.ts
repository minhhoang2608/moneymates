import { CustomCurrencyError } from "../../lib/currency/errors";
import { vi } from "../../i18n/vi";
import { createCustomCurrencyRepository, createGroupRepository, createPreferencesRepository } from "../repositories";
import type { AnyDb } from "../seed";
import { openTestDb } from "../testing/testDb";

function setup() {
  const { db, sqlite } = openTestDb();
  const d = db as unknown as AnyDb;
  return {
    sqlite,
    cur: createCustomCurrencyRepository(d),
    groups: createGroupRepository(d),
    prefs: createPreferencesRepository(d),
  };
}

async function failure(p: Promise<unknown>): Promise<CustomCurrencyError> {
  try {
    await p;
  } catch (e) {
    return e as CustomCurrencyError;
  }
  throw new Error("expected a failure");
}

const LAK = { code: "LAK", name: "Kíp Lào", decimals: 0 };

describe("customCurrencyRepository", () => {
  it("AC1: adds LAK, rejects duplicates and bad input", async () => {
    const { cur, sqlite } = setup();
    await cur.addCurrency({ ...LAK, code: " lak " });
    expect(await cur.list()).toEqual([{ code: "LAK", nameVi: "Kíp Lào", minorDigits: 0 }]);
    expect((sqlite.prepare("select code from custom_currencies").get() as any).code).toBe("LAK");

    const dupBuiltIn = await failure(cur.addCurrency({ code: "USD", name: "x", decimals: 2 }));
    expect(dupBuiltIn.code).toBe("duplicate");
    expect(dupBuiltIn.message).toBe(vi.currency.duplicate);
    expect((await failure(cur.addCurrency({ ...LAK, code: "lak" }))).code).toBe("duplicate");
    for (const code of ["LA", "LAK1", "L4K"])
      expect((await failure(cur.addCurrency({ ...LAK, code }))).code).toBe("invalid_code");
    expect((await failure(cur.addCurrency({ code: "XYZ", name: " ", decimals: 0 }))).code).toBe("invalid_name");
    expect((await failure(cur.addCurrency({ code: "XYZ", name: "x", decimals: 1 }))).code).toBe("invalid_decimals");
  });

  it("AC1: re-adding after a soft delete works", async () => {
    const { cur } = setup();
    const row = await cur.addCurrency(LAK);
    await cur.deleteCurrency(row.id);
    await cur.addCurrency(LAK);
    expect(await cur.list()).toHaveLength(1);
  });

  it("AC2: an unused currency can be edited and deleted", async () => {
    const { cur, sqlite, prefs } = setup();
    const row = await cur.addCurrency(LAK);
    await new Promise((r) => setTimeout(r, 5));
    await cur.updateCurrency(row.id, { code: "laq", name: "Kíp", decimals: 2 });
    expect(await cur.list()).toEqual([{ code: "LAQ", nameVi: "Kíp", minorDigits: 2 }]);
    expect((sqlite.prepare("select updated_at from custom_currencies").get() as any).updated_at).not.toBe(
      row.updated_at,
    );

    await prefs.setDefaultCurrency("LAQ");
    await cur.updateCurrency(row.id, { code: "LAK" });
    expect(await prefs.getDefaultCurrency()).toBe("LAK");
    await cur.deleteCurrency(row.id);
    expect(await cur.list()).toEqual([]);
    expect((sqlite.prepare("select deleted_at from custom_currencies").get() as any).deleted_at).not.toBeNull();
    expect(await prefs.getDefaultCurrency()).toBe("VND");
  });

  it("AC3: a currency used by live groups only allows a name change", async () => {
    const { cur, groups } = setup();
    const row = await cur.addCurrency(LAK);
    const g1 = await groups.createGroup({ name: "Viêng Chăn", currency: "LAK" });
    await cur.updateCurrency(row.id, { name: "Kíp Lào mới" });
    for (const patch of [{ code: "LAQ" }, { decimals: 2 }]) {
      expect((await failure(cur.updateCurrency(row.id, patch))).code).toBe("in_use");
    }
    const del = await failure(cur.deleteCurrency(row.id));
    expect(del.code).toBe("in_use");
    expect(del.count).toBe(1);
    expect(del.firstGroupName).toBe("Viêng Chăn");
    expect(await cur.groupsUsingCurrency("LAK")).toEqual({ count: 1, firstGroupName: "Viêng Chăn" });

    await groups.createGroup({ name: "Luang Prabang", currency: "LAK" });
    expect((await failure(cur.deleteCurrency(row.id))).count).toBe(2);

    await groups.deleteGroup(g1.id);
    expect(await cur.groupsUsingCurrency("LAK")).toEqual({ count: 1, firstGroupName: "Luang Prabang" });
  });

  it("AC4: built-in currencies are never listed and can't be changed", async () => {
    const { cur } = setup();
    expect(await cur.list()).toEqual([]);
    for (const code of ["VND", "USD"]) expect(() => cur.assertEditable(code)).toThrow(CustomCurrencyError);
    expect(() => cur.assertEditable("LAK")).not.toThrow();
  });
});
