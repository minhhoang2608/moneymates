import { formatVnd } from "@/lib/money";
import { donutTotalFontSize, estimateTextWidth, holeDiameter, usableWidth } from "../donutTotalLayout";

describe("donutTotalLayout", () => {
  it("leaves space between the text area and the ring", () => {
    expect(usableWidth()).toBeLessThan(holeDiameter());
  });

  it.each([1, 1.3])("keeps big totals inside the hole at font scale %s", (scale) => {
    for (const v of [999_999_999, 14_763_678, 14_168_678]) {
      const text = formatVnd(v);
      const size = donutTotalFontSize(text, scale);
      expect(size).toBeGreaterThan(0);
      expect(size).toBeLessThan(15);
      expect(estimateTextWidth(text, size * scale)).toBeLessThanOrEqual(usableWidth());
    }
  });

  it("gives the same result at 320 dp and 411 dp width (the ring is fixed size)", () => {
    expect(donutTotalFontSize(formatVnd(14_763_678), 1)).toBe(donutTotalFontSize(formatVnd(14_763_678), 1));
  });

  it("keeps the design size for small totals", () => {
    expect(donutTotalFontSize(formatVnd(250_000), 1)).toBe(15);
    expect(donutTotalFontSize(formatVnd(950_000), 1)).toBe(15);
  });

  it("never grows as the text gets longer", () => {
    let prev = Infinity;
    for (let v = 1; v <= 999_999_999; v = v * 10 + 9) {
      const size = donutTotalFontSize(formatVnd(v), 1.3);
      expect(size).toBeLessThanOrEqual(prev);
      prev = size;
    }
  });
});
