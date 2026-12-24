import { BUILT_IN_CURRENCIES } from "../catalog";
import { searchCurrencies } from "../search";

describe("searchCurrencies", () => {
  it.each(["USD", "usd", " Usd ", "đô", "do", "Đô la", "d̂ô".normalize("NFD")])("%j → USD first", (q) => {
    expect(searchCurrencies(q)[0].code).toBe("USD");
  });
  it.each(["yen", "yên"])("%s → JPY", (q) => {
    expect(searchCurrencies(q)[0].code).toBe("JPY");
  });
  it("empty or blank query returns the whole catalog in order", () => {
    expect(searchCurrencies("")).toEqual(BUILT_IN_CURRENCIES);
    expect(searchCurrencies("   ")).toEqual(BUILT_IN_CURRENCIES);
  });
  it("no match → []", () => {
    expect(searchCurrencies("zzzz")).toEqual([]);
  });
  it("accepts a custom list", () => {
    const list = [{ code: "XAU", nameVi: "Vàng", minorDigits: 2 as const }];
    expect(searchCurrencies("vang", list)).toEqual(list);
  });
});
