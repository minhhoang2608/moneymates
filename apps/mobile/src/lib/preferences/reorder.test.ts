import { clampDrag, moveItem, rowShift, targetIndex } from "./reorder";

const H = 56;

describe("targetIndex", () => {
  it("moves down and up by whole rows, rounding half rows", () => {
    expect(targetIndex(0, 1.2 * H, H, 4)).toBe(1);
    expect(targetIndex(0, 0.6 * H, H, 4)).toBe(1);
    expect(targetIndex(0, 0.4 * H, H, 4)).toBe(0);
    expect(targetIndex(3, -2.1 * H, H, 4)).toBe(1);
    expect(targetIndex(1, 10 * H, H, 4)).toBe(3);
    expect(targetIndex(1, -10 * H, H, 4)).toBe(0);
  });
});

describe("clampDrag", () => {
  it("keeps the row inside the card", () => {
    expect(clampDrag(0, -100, H, 4)).toBe(0);
    expect(clampDrag(3, 100, H, 4)).toBe(0);
    expect(clampDrag(0, 1000, H, 4)).toBe(3 * H);
    expect(clampDrag(2, -1000, H, 4)).toBe(-2 * H);
    expect(clampDrag(1, 30, H, 4)).toBe(30);
  });
});

describe("rowShift", () => {
  it("opens the gap dragging down and closes it when moving back", () => {
    expect([0, 1, 2, 3].map((i) => rowShift(i, 0, 2, H))).toEqual([0, -H, -H, 0]);
    expect([0, 1, 2, 3].map((i) => rowShift(i, 0, 0, H))).toEqual([0, 0, 0, 0]);
  });
  it("opens the gap dragging up", () => {
    expect([0, 1, 2, 3].map((i) => rowShift(i, 3, 1, H))).toEqual([0, H, H, 0]);
  });
  it("shifts nothing when idle", () => {
    expect([0, 1].map((i) => rowShift(i, -1, 0, H))).toEqual([0, 0]);
  });
});

describe("moveItem", () => {
  it("moves down and up", () => {
    expect(moveItem(["a", "b", "c"], 0, 2)).toEqual(["b", "c", "a"]);
    expect(moveItem(["a", "b", "c"], 2, 0)).toEqual(["c", "a", "b"]);
  });
});
