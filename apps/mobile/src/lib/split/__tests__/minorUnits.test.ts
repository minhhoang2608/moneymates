import { splitByAmount, splitByItem, splitByPercent, splitEqual } from "..";

const sum = (shares: { amount: number }[]) => shares.reduce((s, x) => s + x.amount, 0);

describe("splits on minor units (cents)", () => {
  it("equal: 10,00 USD among 3 → 334/333/333", () => {
    const r = splitEqual(1000, ["a", "b", "c"]);
    if (!r.ok) throw new Error("expected ok");
    expect(r.shares.map((s) => s.amount)).toEqual([334, 333, 333]);
    expect(sum(r.shares)).toBe(1000);
  });
  it("percent: 1001 at 50/50 → 501/500", () => {
    const r = splitByPercent(1001, [
      { memberId: "a", bp: 5000 },
      { memberId: "b", bp: 5000 },
    ]);
    if (!r.ok) throw new Error("expected ok");
    expect(r.shares.map((s) => s.amount)).toEqual([501, 500]);
  });
  it("by amount: exact ok, short reports diff", () => {
    expect(
      splitByAmount(1000, [
        { memberId: "a", amount: 600 },
        { memberId: "b", amount: 400 },
      ]).ok,
    ).toBe(true);
    expect(
      splitByAmount(1000, [
        { memberId: "a", amount: 600 },
        { memberId: "b", amount: 399 },
      ]),
    ).toEqual({
      ok: false,
      reason: "short",
      diff: 1,
    });
  });
  it("by item with service fee keeps the sum", () => {
    const r = splitByItem({
      items: [
        { id: "1", name: "x", amount: 1000, memberIds: ["a"] },
        { id: "2", name: "y", amount: 501, memberIds: ["a", "b"] },
      ],
      serviceFee: 151,
      total: 1652,
    });
    if (!r.ok) throw new Error("expected ok");
    expect(sum(r.shares)).toBe(1652);
  });
});
