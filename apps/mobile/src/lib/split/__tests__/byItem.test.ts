import { splitByItem, type BillItem, type ByItemResult } from "../index";

const amounts = (r: ByItemResult) => {
  if (!r.ok) throw new Error(`expected ok, got ${r.reason}`);
  return Object.fromEntries(r.shares.map((s) => [s.memberId, s.amount]));
};
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

const ALL = ["Tôi", "An", "Bình", "Chi"];
const banhCanBill: BillItem[] = [
  { id: "i1", name: "Bánh căn hải sản", amount: 120_000, memberIds: ["Tôi", "An"] },
  { id: "i2", name: "Bánh căn trứng", amount: 90_000, memberIds: ["Bình", "Chi"] },
  { id: "i3", name: "Xíu mại", amount: 60_000, memberIds: ALL },
  { id: "i4", name: "Nước uống", amount: 60_000, memberIds: ALL },
];

describe("splitByItem", () => {
  it("AC1: splits the 345.000đ bill with a service fee exactly", () => {
    const r = splitByItem({ items: banhCanBill, serviceFee: 15_000, total: 345_000 });
    expect(r.ok).toBe(true);
    expect(amounts(r)).toEqual({ Tôi: 94_091, An: 94_091, Bình: 78_409, Chi: 78_409 });
    if (r.ok) {
      expect(r.shares.map((s) => s.memberId)).toEqual(ALL);
      expect(r.difference).toBe(0);
      expect(sum(r.shares.map((s) => s.amount))).toBe(345_000);
    }
  });

  it("AC2: an item with no people returns itemWithoutPeople with its id", () => {
    const items = [...banhCanBill, { id: "i5", name: "Trà đá", amount: 10_000, memberIds: [] }];
    expect(splitByItem({ items, serviceFee: 15_000, total: 355_000 })).toEqual({
      ok: false,
      reason: "itemWithoutPeople",
      itemId: "i5",
    });
  });

  it("AC2: itemWithoutPeople is reported before a total mismatch", () => {
    const items = [{ id: "x", name: "A", amount: 1_000, memberIds: [] }];
    expect(splitByItem({ items, total: 5 })).toEqual({ ok: false, reason: "itemWithoutPeople", itemId: "x" });
  });

  it("AC3: items + fees above the total returns the difference and totalMismatch", () => {
    const items = [...banhCanBill, { id: "i5", name: "Trà đá", amount: 10_000, memberIds: ["An"] }];
    expect(splitByItem({ items, serviceFee: 15_000, total: 345_000 })).toEqual({
      ok: false,
      reason: "totalMismatch",
      difference: 10_000,
    });
  });

  it("AC3: items short of the total gives a negative difference", () => {
    expect(splitByItem({ items: banhCanBill, total: 345_000 })).toEqual({
      ok: false,
      reason: "totalMismatch",
      difference: -15_000,
    });
  });

  it("AC4: a 20.000đ discount reduces shares in proportion to item totals", () => {
    const r = splitByItem({ items: banhCanBill, discount: 20_000, total: 310_000 });
    // Subtotals 90.000 / 90.000 / 75.000 / 75.000 → discounts 5.455 / 5.455 / 4.545 / 4.545.
    expect(amounts(r)).toEqual({ Tôi: 84_545, An: 84_545, Bình: 70_455, Chi: 70_455 });
    if (r.ok) expect(sum(r.shares.map((s) => s.amount))).toBe(310_000);
  });

  it("AC4: fee and discount together net out proportionally and sum exactly", () => {
    const r = splitByItem({ items: banhCanBill, serviceFee: 15_000, discount: 20_000, total: 325_000 });
    expect(amounts(r)).toEqual({ Tôi: 88_636, An: 88_636, Bình: 73_864, Chi: 73_864 });
  });

  it("adds tax in proportion to item subtotals", () => {
    const items: BillItem[] = [
      { id: "a", name: "Cơm", amount: 100_000, memberIds: ["Tôi"] },
      { id: "b", name: "Phở", amount: 300_000, memberIds: ["An"] },
    ];
    expect(amounts(splitByItem({ items, tax: 40_000, total: 440_000 }))).toEqual({ Tôi: 110_000, An: 330_000 });
  });

  it("treats null fee, tax and discount as zero", () => {
    const r = splitByItem({ items: banhCanBill, serviceFee: null, tax: null, discount: null, total: 330_000 });
    expect(amounts(r)).toEqual({ Tôi: 90_000, An: 90_000, Bình: 75_000, Chi: 75_000 });
  });

  it("uses memberOrder for the stable order and the item remainder", () => {
    const items: BillItem[] = [{ id: "a", name: "Lẩu", amount: 100_000, memberIds: ["An", "Bình", "Tôi"] }];
    const r = splitByItem({ items, total: 100_000, memberOrder: ["Tôi", "An", "Bình", "Chi"] });
    expect(r.ok && r.shares).toEqual([
      { memberId: "Tôi", amount: 33_334 },
      { memberId: "An", amount: 33_333 },
      { memberId: "Bình", amount: 33_333 },
    ]);
  });

  it("shares fees equally when every item is 0đ", () => {
    const items: BillItem[] = [{ id: "a", name: "Tặng", amount: 0, memberIds: ["Tôi", "An"] }];
    expect(amounts(splitByItem({ items, serviceFee: 3, total: 3 }))).toEqual({ Tôi: 2, An: 1 });
  });

  it("stays exact for very large amounts", () => {
    const big = 4_000_000_000_000;
    const items: BillItem[] = [
      { id: "a", name: "A", amount: big, memberIds: ["Tôi"] },
      { id: "b", name: "B", amount: big * 2 + 1, memberIds: ["An"] },
    ];
    const r = splitByItem({ items, serviceFee: 999_999_999, total: big * 3 + 1 + 999_999_999 });
    if (!r.ok) throw new Error("expected ok");
    expect(sum(r.shares.map((s) => s.amount))).toBe(big * 3 + 1 + 999_999_999);
    expect(r.shares.every((s) => Number.isSafeInteger(s.amount))).toBe(true);
  });

  it("throws on invalid input", () => {
    const ok: BillItem = { id: "a", name: "A", amount: 10, memberIds: ["Tôi"] };
    expect(() => splitByItem({ items: [], total: 0 })).toThrow();
    expect(() => splitByItem({ items: [{ ...ok, amount: 1.5 }], total: 2 })).toThrow();
    expect(() => splitByItem({ items: [{ ...ok, amount: -1 }], total: 0 })).toThrow();
    expect(() => splitByItem({ items: [ok], serviceFee: 0.5, total: 10 })).toThrow();
    expect(() => splitByItem({ items: [ok], discount: -5, total: 15 })).toThrow();
    expect(() => splitByItem({ items: [ok], total: -1 })).toThrow();
    expect(() => splitByItem({ items: [ok, ok], total: 20 })).toThrow();
    expect(() => splitByItem({ items: [{ ...ok, memberIds: ["Tôi", "Tôi"] }], total: 10 })).toThrow();
    expect(() => splitByItem({ items: [ok], total: 10, memberOrder: ["Tôi", "Tôi"] })).toThrow();
  });

  describe("AC5: property — shares are integers that sum to items + fee + tax − discount", () => {
    // Deterministic PRNG (mulberry32) so the test never flakes.
    function rng(seed: number) {
      let a = seed >>> 0;
      return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    }

    it("holds for 2.000 random bills", () => {
      const rand = rng(20261223);
      const int = (max: number) => Math.floor(rand() * (max + 1));
      for (let run = 0; run < 2_000; run++) {
        const people = Array.from({ length: 1 + int(7) }, (_, i) => `m${i}`);
        const items: BillItem[] = Array.from({ length: 1 + int(9) }, (_, i) => {
          const chosen = people.filter(() => rand() < 0.5);
          return {
            id: `i${i}`,
            name: `Món ${i}`,
            amount: int(3) === 0 ? int(9) : int(2_000_000),
            memberIds: chosen.length > 0 ? chosen : [people[int(people.length - 1)]],
          };
        });
        const itemsTotal = sum(items.map((i) => i.amount));
        const serviceFee = int(2) === 0 ? 0 : int(200_000);
        const tax = int(2) === 0 ? 0 : int(200_000);
        const discount = int(2) === 0 ? 0 : int(itemsTotal + serviceFee + tax);
        const expected = itemsTotal + serviceFee + tax - discount;
        const r = splitByItem({ items, serviceFee, tax, discount, total: expected, memberOrder: people });
        if (!r.ok) throw new Error(`run ${run}: ${r.reason}`);
        const xs = r.shares.map((s) => s.amount);
        expect(sum(xs)).toBe(expected);
        expect(xs.every((x) => Number.isSafeInteger(x) && x >= 0)).toBe(true);
      }
    });
  });
});
