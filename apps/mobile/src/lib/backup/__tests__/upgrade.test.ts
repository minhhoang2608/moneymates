import { upgradeSnapshot } from "../upgrade";
import { makeSnapshot } from "../__fixtures__/snapshot";

describe("upgradeSnapshot", () => {
  it("applies upgraders in order", () => {
    const order: number[] = [];
    const step = (n: number) => (s: any) => {
      order.push(n);
      return { ...s, schemaVersion: `${s.schemaVersion}+${n}` };
    };
    const out = upgradeSnapshot(makeSnapshot(), 1, { 1: step(1), 2: step(2) }, 3);
    expect(order).toEqual([1, 2]);
    expect(out.schemaVersion).toBe("0012_category_spelling+1+2");
  });
  it("is the identity at the current version", () => {
    const s = makeSnapshot();
    expect(upgradeSnapshot(s, 1)).toBe(s);
  });
  it("throws for a newer version", () => {
    expect(() => upgradeSnapshot(makeSnapshot(), 2)).toThrow();
  });
});
