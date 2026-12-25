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
  it("is empty with reduce motion and fades in otherwise", () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { listSwapProps, listSwap } = require("../layout");
    expect(listSwapProps(true)).toEqual({});
    expect(listSwapProps(false).entering).toBe(listSwap);
    expect(listSwap.getDuration()).toBeLessThanOrEqual(150);
  });
});
