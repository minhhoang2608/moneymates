import type { Currency } from "../../currency";
import { summarizeUnconverted } from "../unconvertedSummary";

const names = new Map([
  ["a", "New York"],
  ["b", "Seoul"],
  ["c", "Tokyo"],
]);

describe("summarizeUnconverted (#896)", () => {
  it("returns null for nothing or when amounts net to zero", () => {
    expect(summarizeUnconverted([], names)).toBeNull();
    expect(
      summarizeUnconverted(
        [
          { groupId: "a", currency: "USD", amount: 500 },
          { groupId: "b", currency: "USD", amount: -500 },
        ],
        names,
      ),
    ).toBeNull();
  });

  it("formats one currency", () => {
    expect(summarizeUnconverted([{ groupId: "a", currency: "USD", amount: 12_000 }], names)).toEqual({
      text: "120,00 USD",
      groupNames: ["New York"],
      targetGroupId: "a",
    });
  });

  it("sums per currency, orders by code and joins with a dot", () => {
    const s = summarizeUnconverted(
      [
        { groupId: "c", currency: "JPY", amount: 5000 },
        { groupId: "a", currency: "USD", amount: 10_000 },
        { groupId: "b", currency: "USD", amount: 2000 },
      ],
      names,
    );
    expect(s?.text).toBe("5.000 JPY · 120,00 USD");
    expect(s?.groupNames).toEqual(["Tokyo", "New York", "Seoul"]);
  });

  it("shows a minus for what I owe and targets the largest absolute amount", () => {
    const s = summarizeUnconverted(
      [
        { groupId: "a", currency: "USD", amount: 1000 },
        { groupId: "b", currency: "USD", amount: -3000 },
      ],
      names,
    );
    expect(s?.text).toBe("-20,00 USD");
    expect(s?.targetGroupId).toBe("b");
  });

  it("uses the digits of an own currency", () => {
    const own: Currency[] = [{ code: "XYZ", nameVi: "Xyz", minorDigits: 0 }];
    expect(summarizeUnconverted([{ groupId: "a", currency: "XYZ", amount: 12_345 }], names, own)?.text).toBe(
      "12.345 XYZ",
    );
  });
});
