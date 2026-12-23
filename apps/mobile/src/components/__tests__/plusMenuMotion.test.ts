import { ARC_ITEMS, PLUS_ROTATE_DEG, PLUS_STAGGER_MS, arcDelay } from "../plusMenuMotion";

describe("plusMenuMotion", () => {
  it("staggers the four buttons by 70 ms and rotates the + by 135°", () => {
    expect([0, 1, 2, 3].map((i) => arcDelay(i, false))).toEqual([0, 70, 140, 210]);
    expect(PLUS_STAGGER_MS).toBe(70);
    expect(PLUS_ROTATE_DEG).toBe(135);
  });

  it("has no delay with reduce motion", () => {
    expect([0, 1, 2, 3].map((i) => arcDelay(i, true))).toEqual([0, 0, 0, 0]);
  });

  it("lists the four destinations in board order", () => {
    expect(ARC_ITEMS.map((i) => i.route)).toEqual(["/transaction/new", "/voice", "/bill", "/scan"]);
  });
});
