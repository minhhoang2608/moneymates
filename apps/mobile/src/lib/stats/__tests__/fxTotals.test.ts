import type { Currency } from "../../currency";
import { convertGroupBuckets, type GroupBucket } from "../fxTotals";

const b = (groupId: string, currency: string, rate: number | null, key: string, amount: number): GroupBucket => ({
  groupId,
  currency,
  rate,
  key,
  amount,
});

describe("convertGroupBuckets (#886)", () => {
  it("passes VND groups through unchanged and adds buckets per key", () => {
    const { totals, unconverted } = convertGroupBuckets([
      b("a", "VND", null, "d1", 500_000),
      b("c", "VND", null, "d1", 1),
    ]);
    expect(Object.fromEntries(totals)).toEqual({ d1: 500_001 });
    expect(unconverted).toEqual([]);
  });

  it("converts 10,00 USD at 26.000đ to 260.000đ and adds it to the VND bucket", () => {
    const { totals } = convertGroupBuckets([b("a", "VND", null, "m", 500_000), b("u", "USD", 260_000_000, "m", 1000)]);
    expect(totals.get("m")).toBe(760_000);
  });

  it("moves a group without a rate to unconverted, summed per group and ordered", () => {
    const { totals, unconverted } = convertGroupBuckets([
      b("z", "USD", null, "d1", 5000),
      b("z", "USD", null, "d2", 7000),
      b("y", "JPY", null, "d1", 300),
      b("x", "JPY", null, "d1", 0),
    ]);
    expect(totals.size).toBe(0);
    expect(unconverted).toEqual([
      { groupId: "y", currency: "JPY", amount: 300 },
      { groupId: "z", currency: "USD", amount: 12_000 },
    ]);
  });

  it("rounds half up once per bucket", () => {
    // 1 USD cent at 26.050đ = 260,5đ → 261đ
    expect(convertGroupBuckets([b("u", "USD", 260_500_000, "m", 1)]).totals.get("m")).toBe(261);
  });

  it("uses 0 decimals for JPY and the decimals of a custom currency", () => {
    expect(convertGroupBuckets([b("j", "JPY", 1_705_000, "m", 1000)]).totals.get("m")).toBe(170_500);
    const lak: Currency = { code: "LAK", nameVi: "Kíp", minorDigits: 2 };
    expect(convertGroupBuckets([b("l", "LAK", 12_000, "m", 10_000)], [lak]).totals.get("m")).toBe(120);
  });
});
