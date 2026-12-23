import { quickAmounts, remainingAmount, validatePartialPayment } from "../partialPayment";

describe("quickAmounts", () => {
  it.each([
    [550000, 550000, 275000],
    [275001, 275001, 137500],
    [2, 2, 1],
    [1, 1, null],
    [0, 0, null],
  ])("remaining %d", (r, full, half) => {
    expect(quickAmounts(r)).toEqual({ full, half });
  });
});

describe("validatePartialPayment", () => {
  it.each([
    [300000, 250000, { ok: false, reason: "above_remaining" }],
    [0, 250000, { ok: false, reason: "zero" }],
    [250000, 250000, { ok: true }],
    [-1, 250000, { ok: false, reason: "negative" }],
    [1.5, 250000, { ok: false, reason: "not_integer" }],
    [NaN, 250000, { ok: false, reason: "not_integer" }],
    [1000, 0, { ok: false, reason: "nothing_remaining" }],
  ])("amount %d remaining %d", (a, r, out) => {
    expect(validatePartialPayment(a, r)).toEqual(out);
  });
});

describe("remainingAmount", () => {
  it("subtracts payments and clamps at 0", () => {
    expect(remainingAmount(550000, [])).toBe(550000);
    expect(remainingAmount(550000, [{ amount: 300000 }, { amount: 100000 }])).toBe(150000);
    expect(remainingAmount(100, [{ amount: 300 }])).toBe(0);
  });
  it("throws on non-integers", () => {
    expect(() => remainingAmount(1.5, [])).toThrow(RangeError);
    expect(() => remainingAmount(10, [{ amount: 0.5 }])).toThrow(RangeError);
  });
});
