import { BUILT_IN_CURRENCIES, findCurrency, isBuiltInCurrency, mergeCatalog } from "../catalog";

describe("catalog", () => {
  it("has unique 3-letter upper-case codes, VND first", () => {
    const codes = BUILT_IN_CURRENCIES.map((c) => c.code);
    expect(new Set(codes).size).toBe(codes.length);
    codes.forEach((c) => expect(c).toMatch(/^[A-Z]{3}$/));
    expect(codes[0]).toBe("VND");
  });
  it.each([
    ["VND", 0],
    ["JPY", 0],
    ["KRW", 0],
    ["USD", 2],
    ["EUR", 2],
    ["THB", 2],
    ["SGD", 2],
    ["CNY", 2],
  ])("%s has %i minor digits", (code, digits) => {
    expect(findCurrency(code)?.minorDigits).toBe(digits);
  });
  it("finds case-insensitively", () => {
    expect(findCurrency("usd")?.code).toBe("USD");
    expect(findCurrency("XXX")).toBeUndefined();
  });

  it("LAK is not built in; it is a currency users add", () => {
    expect(isBuiltInCurrency("LAK")).toBe(false);
    expect(isBuiltInCurrency("usd")).toBe(true);
  });
  it("mergeCatalog lists built-ins first, then own, and built-in wins a clash", () => {
    const lak = { code: "LAK", nameVi: "Kíp Lào", minorDigits: 0 as const };
    const fake = { code: "USD", nameVi: "x", minorDigits: 0 as const };
    const merged = mergeCatalog([lak, fake]);
    expect(merged.slice(0, BUILT_IN_CURRENCIES.length)).toEqual([...BUILT_IN_CURRENCIES]);
    expect(merged[merged.length - 1]).toEqual(lak);
    expect(merged).toHaveLength(BUILT_IN_CURRENCIES.length + 1);
    expect(findCurrency("lak", [lak])).toEqual(lak);
    expect(findCurrency("LAK")).toBeUndefined();
  });
});
