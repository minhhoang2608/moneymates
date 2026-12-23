import { ARC_ITEMS, PLUS_ROTATE_DEG, PLUS_STAGGER_MS, arcDelay, groupIdFromPath } from "../plusMenuMotion";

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
    expect(ARC_ITEMS.map((i) => i.route)).toEqual([
      "/transaction/new",
      "/transaction/new",
      "/transaction/new",
      "/scan",
    ]);
    expect(ARC_ITEMS.map((i) => i.mode)).toEqual([undefined, "voice", "bill", undefined]);
  });

  it("groupIdFromPath finds the group of a group detail page only", () => {
    expect(groupIdFromPath("/group/abc-123")).toBe("abc-123");
    for (const p of ["/group/edit", "/group/summary", "/group/recap", "/group/share-summary", "/groups", "/", null])
      expect(groupIdFromPath(p)).toBeNull();
  });
});
