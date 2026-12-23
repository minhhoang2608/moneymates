import { formatShortAmount } from "../formatShortAmount";

describe("formatShortAmount (#541 AC2)", () => {
  it.each([
    [0, "0"],
    [500, "500"],
    [999, "999"],
    [1000, "1k"],
    [1499, "1k"],
    [1500, "2k"],
    [120000, "120k"],
    [999499, "999k"],
    [999500, "1tr"],
    [999999, "1tr"],
    [1000000, "1tr"],
    [1200000, "1,2tr"],
    [1250000, "1,3tr"],
    [1240000, "1,2tr"],
    [12500000, "12,5tr"],
    [999950000, "1tỷ"],
    [1000000000, "1tỷ"],
    [1200000000, "1,2tỷ"],
    [-120000, "-120k"],
  ])("%i -> %s", (v, s) => {
    expect(formatShortAmount(v)).toBe(s);
  });

  it("rejects non-integers", () => {
    expect(() => formatShortAmount(1.5)).toThrow();
    expect(() => formatShortAmount(NaN)).toThrow();
  });
});
