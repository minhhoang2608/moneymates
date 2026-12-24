import { currencyAnswer } from "../parseTextFixtures";

describe("#902: the mock implements the currency contract", () => {
  it("returns minor units, other_currency, or null without a currency", () => {
    expect(currencyAnswer({ text: "taxi 12,5", currency: "USD", decimals: 2 })).toEqual({
      amount: 1250,
      other_currency: null,
    });
    expect(currencyAnswer({ sentence: "lẩu 20 euro", currency: "USD", decimals: 2 })).toEqual({
      amount: null,
      other_currency: "EUR",
    });
    expect(currencyAnswer({ text: "ramen 1500", currency: "JPY", decimals: 0 })?.amount).toBe(1500);
    expect(currencyAnswer({ text: "phở 50k" })).toBeNull();
  });
});
