import { formatMoney } from "../formatMoney";
import { formatVnd } from "../formatVnd";

const USD = { code: "USD", minorDigits: 2 };
const JPY = { code: "JPY", minorDigits: 0 };
const VND = { code: "VND", minorDigits: 0 };

describe("formatMoney", () => {
  it.each([
    [1250, "12,50 USD"],
    [5, "0,05 USD"],
    [0, "0,00 USD"],
    [123456, "1.234,56 USD"],
    [123456789, "1.234.567,89 USD"],
    [-1250, "-12,50 USD"],
  ])("USD %i → %s", (n, out) => {
    expect(formatMoney(n, USD)).toBe(out);
  });
  it("JPY has no decimals", () => {
    expect(formatMoney(1500, JPY)).toBe("1.500 JPY");
  });
  it("VND is unchanged", () => {
    expect(formatMoney(1250000, VND)).toBe(formatVnd(1250000));
    expect(formatMoney(1250000, VND)).toBe("1.250.000đ");
  });
  it("throws on non-integers", () => {
    expect(() => formatMoney(1.5, USD)).toThrow(RangeError);
  });
});
