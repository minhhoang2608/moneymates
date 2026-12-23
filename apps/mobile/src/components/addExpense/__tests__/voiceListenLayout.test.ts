import { voiceListenHeight, voiceListenLayout } from "../voiceListenLayout";

/** 92% of the screen minus the header of the sheet. */
const room = (screen: number) => Math.floor(screen * 0.92 - 196);

describe("voiceListenLayout (#684)", () => {
  it.each([
    ["no inset", 0],
    ["a gesture bar", 24],
    ["three navigation buttons", 48],
  ])("640 high with %s: a two-line sentence, the stop button and the caption fit", (_name, inset) => {
    const layout = voiceListenLayout(room(640), inset);
    expect(voiceListenHeight(layout, 1, 2)).toBeLessThanOrEqual(room(640));
    expect(layout.paddingBottom).toBeGreaterThan(inset);
  });

  it("still fits at 640 with large system text", () => {
    expect(voiceListenHeight(voiceListenLayout(room(640), 48, 1.3), 1.3)).toBeLessThanOrEqual(room(640));
  });

  it.each([0, 24, 48])("844 high keeps the design with an inset of %i", (inset) => {
    expect(voiceListenLayout(room(844), inset)).toMatchObject({ examples: 2, paddingTop: 22, gap: 14, bars: 48 });
  });
});
