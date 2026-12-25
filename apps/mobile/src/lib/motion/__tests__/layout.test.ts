import { fadeInProps, motionProps } from "../layout";

describe("motion layout helpers", () => {
  it("returns entering, exiting and layout animations by default", () => {
    const p = motionProps(false);
    expect(p.entering).toBeDefined();
    expect(p.exiting).toBeDefined();
    expect(p.layout).toBeDefined();
    expect(fadeInProps(false).entering).toBeDefined();
  });

  it("returns nothing with reduce motion", () => {
    expect(motionProps(true)).toEqual({});
    expect(fadeInProps(true)).toEqual({});
  });
});

describe("list swap", () => {
  it("is empty with reduce motion and fits the 300 ms budget otherwise", () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { listSwapProps, listSwap } = require("../layout");
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { durations } = require("../durations");
    expect(listSwapProps(true)).toEqual({});
    expect(listSwapProps(false).entering).toBe(listSwap);
    expect(durations.press).toBeLessThanOrEqual(150);
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { SEARCH_DEBOUNCE_MS } = require("../../../../app/(tabs)/history");
    expect(SEARCH_DEBOUNCE_MS + durations.press).toBeLessThanOrEqual(300);
  });
});
