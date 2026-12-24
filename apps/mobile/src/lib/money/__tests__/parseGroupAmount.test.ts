import { formatMoney } from "../formatMoney";
import { parseGroupAmount } from "../parseGroupAmount";

const USD = { currency: "USD", decimals: 2 };
const EUR = { currency: "EUR", decimals: 2 };
const JPY = { currency: "JPY", decimals: 0 };
const KRW = { currency: "KRW", decimals: 0 };
const VND = { currency: "VND", decimals: 0 };
const LAK = { currency: "LAK", decimals: 2 };

describe("parseGroupAmount", () => {
  it.each([
    ["taxi 12,5", USD, 1250],
    ["taxi 12", USD, 1200],
    ["1.234,56", USD, 123456],
    ["20 usd", USD, 2000],
    ["20 đô", USD, 2000],
    ["ramen 1500", JPY, 1500],
    ["15,5", LAK, 1550],
    ["20 euro", EUR, 2000],
    ["12.5", USD, 1250],
    ["1.500", USD, 150000],
  ])("%s → %i", (text, opts, amount) => {
    expect(parseGroupAmount(text, opts)).toEqual({ amount });
  });

  it("formats the parsed amounts", () => {
    expect(formatMoney(1250, { code: "USD", minorDigits: 2 })).toBe("12,50 USD");
    expect(formatMoney(1500, { code: "JPY", minorDigits: 0 })).toBe("1.500 JPY");
  });

  it.each([
    ["lẩu 800k", USD, "VND"],
    ["2 nghìn", USD, "VND"],
    ["1tr2", USD, "VND"],
    ["1 triệu", USD, "VND"],
    ["20 euro", USD, "EUR"],
    ["20 đô", EUR, "USD"],
  ])("%s asks for the currency (%s)", (text, opts, code) => {
    const r = parseGroupAmount(text, opts);
    expect(r).toEqual({ otherCurrency: code });
    expect(r).not.toHaveProperty("amount");
  });

  it("keeps the k/tr units in 0-decimal groups", () => {
    expect(parseGroupAmount("ramen 2k", JPY)).toEqual({ amount: 2000 });
    expect(parseGroupAmount("1tr", JPY)).toEqual({ amount: 1_000_000 });
    expect(parseGroupAmount("5k", KRW)).toEqual({ amount: 5000 });
  });

  it.each([
    ["50k", 50_000],
    ["1tr2", 1_200_000],
    ["1.5tr", 1_500_000],
    ["50.000", 50_000],
    ["cafe 30k", 30_000],
    ["20 đồng", 20],
  ])("VND group %s → %i like parseAmount", (text, amount) => {
    expect(parseGroupAmount(text, VND)).toEqual({ amount });
  });

  it("VND group with a foreign currency asks", () => {
    expect(parseGroupAmount("20 euro", VND)).toEqual({ otherCurrency: "EUR" });
  });

  it("rounds half up on digit strings", () => {
    expect(parseGroupAmount("12,555", USD)).toEqual({ amount: 1256 });
    expect(parseGroupAmount("12,554", USD)).toEqual({ amount: 1255 });
    expect(parseGroupAmount("0,005", USD)).toEqual({ amount: 1 });
    expect(parseGroupAmount("12,5", JPY)).toEqual({ amount: 13 });
  });

  it("returns null without a usable amount", () => {
    expect(parseGroupAmount("99999999999999999999", USD)).toBeNull();
    expect(parseGroupAmount("ăn trưa", USD)).toBeNull();
    expect(parseGroupAmount("0", USD)).toBeNull();
  });
});
