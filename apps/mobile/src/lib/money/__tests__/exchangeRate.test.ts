import { formatExchangeRate, parseExchangeRate, toVnd } from "../exchangeRate";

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
