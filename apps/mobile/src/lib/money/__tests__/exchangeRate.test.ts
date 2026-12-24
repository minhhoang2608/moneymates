import {
  formatExchangeRate,
  needsRate,
  parseExchangeRate,
  toVnd,
  vndToGroupAmount,
  vndToGroupCurrency,
} from "../exchangeRate";

const jpy = { minorDigits: 0 };
const usd = { minorDigits: 2 };

describe("toVnd", () => {
  it.each([
    [1001, jpy, 1_705_000, 170_671],
    [3550, usd, 260_000_000, 923_000],
    [1, jpy, 5_000, 1],
    [3, jpy, 5_000, 2],
    [1, jpy, 4_999, 0],
    [-1001, jpy, 1_705_000, -170_671],
    [-1, jpy, 5_000, -1],
    [0, jpy, 1_705_000, 0],
  ])("%d (%j) @ %d = %d", (minor, cur, rate, vnd) => {
    expect(toVnd(minor, cur, rate)).toBe(vnd);
  });

  it("keeps precision for large amounts and throws past the safe range", () => {
    // 9e15 JPY-minor × 1.0001 would lose precision in float math; BigInt keeps it exact.
    expect(toVnd(9_000_000_000_000_000, jpy, 10_001)).toBe(9_000_900_000_000_000);
    expect(() => toVnd(9_000_000_000_000_000, jpy, 20_000)).toThrow(RangeError);
  });

  it("rejects bad input", () => {
    expect(() => toVnd(1.5, jpy, 5_000)).toThrow(RangeError);
    expect(() => toVnd(1, jpy, 0)).toThrow(RangeError);
  });
});

describe("parseExchangeRate / formatExchangeRate", () => {
  it.each([
    ["170,5", 1_705_000],
    ["26.000", 260_000_000],
    ["1,2345", 12_345],
    [" 5 ", 50_000],
  ])("parses %s", (text, rate) => {
    expect(parseExchangeRate(text)).toEqual({ ok: true, rateX10000: rate });
  });

  it.each(["", "abc", "0", "-5", "1,23456", "1.2.3", "0,0000"])("rejects %j", (text) => {
    expect(parseExchangeRate(text)).toEqual({ ok: false });
  });

  it("formats and round-trips", () => {
    expect(formatExchangeRate(1_705_000)).toBe("170,5");
    expect(formatExchangeRate(260_000_000)).toBe("26.000");
    expect(formatExchangeRate(12_345)).toBe("1,2345");
    expect(formatExchangeRate(5)).toBe("0,0005");
    for (const r of [1, 5, 12_345, 1_705_000, 260_000_000]) {
      expect(parseExchangeRate(formatExchangeRate(r))).toEqual({ ok: true, rateX10000: r });
    }
  });
});

describe("vndToGroupCurrency", () => {
  it.each([
    [260_000, 260_000_000, 2, 1000],
    [100_000, 1_705_000, 0, 587],
    [5, 100_000, 0, 1],
    [4, 100_000, 0, 0],
    [923_000, 260_000_000, 2, 3550],
    [-100_000, 1_705_000, 0, -587],
    [0, 1_705_000, 0, 0],
  ])("%dđ @ %d (%d dp) = %d", (vnd, rate, dp, minor) => {
    expect(vndToGroupCurrency(vnd, rate, dp)).toEqual({ ok: true, minor });
  });

  it.each([0, null, undefined, -5, 1.5])("needs a rate when rate is %s", (rate) => {
    expect(vndToGroupCurrency(100_000, rate, 2)).toEqual({ ok: false, reason: "needs_rate" });
  });

  it("stays exact for large amounts and throws past the safe range", () => {
    expect(vndToGroupCurrency(9_000_900_000_000_000, 10_001, 0)).toEqual({
      ok: true,
      minor: 9_000_000_000_000_000,
    });
    expect(() => vndToGroupCurrency(9_000_000_000_000_000, 5_000, 0)).toThrow(RangeError);
    expect(() => vndToGroupCurrency(1.5, 5_000, 0)).toThrow(RangeError);
  });

  it("round-trips through toVnd within half a group unit", () => {
    for (const rate of [5_000, 1_705_000, 260_000_000]) {
      for (const dp of [0, 2]) {
        for (const vnd of [1, 999, 12_345, 260_000, 1_234_567]) {
          const r = vndToGroupCurrency(vnd, rate, dp);
          if (!r.ok) throw new Error("expected ok");
          expect(Number.isSafeInteger(r.minor)).toBe(true);
          const back = toVnd(r.minor, { minorDigits: dp }, rate);
          const halfUnit = rate / 10_000 / 10 ** dp / 2;
          expect(Math.abs(back - vnd)).toBeLessThanOrEqual(Math.ceil(halfUnit));
        }
      }
    }
  });
});

describe("needsRate", () => {
  it.each([
    ["VND", null, false],
    ["USD", null, true],
    ["USD", 0, true],
    ["USD", 260_000_000, false],
  ])("%s @ %s → %s", (currency, exchange_rate, expected) => {
    expect(needsRate({ currency, exchange_rate })).toBe(expected);
  });
});

describe("vndToGroupAmount", () => {
  it("returns VND unchanged and ignores a stray rate", () => {
    expect(vndToGroupAmount(123_456, { currency: "VND", exchange_rate: null }, 0)).toEqual({
      ok: true,
      minor: 123_456,
    });
    expect(vndToGroupAmount(123_456, { currency: "VND", exchange_rate: 5_000 }, 0)).toEqual({
      ok: true,
      minor: 123_456,
    });
  });

  it("delegates for foreign groups", () => {
    expect(vndToGroupAmount(260_000, { currency: "USD", exchange_rate: 260_000_000 }, 2)).toEqual({
      ok: true,
      minor: 1000,
    });
    expect(vndToGroupAmount(260_000, { currency: "USD", exchange_rate: null }, 2)).toEqual({
      ok: false,
      reason: "needs_rate",
    });
  });
});
