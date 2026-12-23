import { amountPadLayout, padHeight } from "../amountPadLayout";

/** 92% of the screen minus the header of the sheet. */
const room = (screen: number) => Math.floor(screen * 0.92 - 196);

describe("amountPadLayout (#679)", () => {
  it.each([
    ["no inset", 0],
    ["a gesture bar", 24],
    ["three navigation buttons", 48],
  ])("640 high with %s: everything fits and stays at least 44 high", (_name, inset) => {
    const layout = amountPadLayout(room(640), inset);
    expect(padHeight(layout)).toBeLessThanOrEqual(room(640));
    expect(layout.key).toBeGreaterThanOrEqual(44);
    expect(layout.button).toBeGreaterThanOrEqual(44);
    expect(layout.paddingBottom).toBe(Math.max(inset, 12));
  });

  it("844 high uses the sizes of the design", () => {
    expect(amountPadLayout(room(844), 34)).toMatchObject({ showTyped: true, valueFont: 44, key: 52, button: 52 });
  });

  it("never needs more than it gets, from 640 up", () => {
    for (let screen = 640; screen <= 1000; screen += 7)
      for (const inset of [0, 24, 34, 48])
        expect(padHeight(amountPadLayout(room(screen), inset))).toBeLessThanOrEqual(room(screen));
  });

  it("drops the typed text only when the smallest sizes don't fit with it", () => {
    expect(amountPadLayout(room(640), 0).showTyped).toBe(true);
    expect(amountPadLayout(room(640), 48).showTyped).toBe(false);
  });
});
