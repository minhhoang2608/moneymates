import { BUILT_IN_CURRENCIES, findCurrency } from "../catalog";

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
});
