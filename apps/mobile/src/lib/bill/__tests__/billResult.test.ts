import { billDateToLocal, formatBillDate } from "../billResult";
import { resizeTarget } from "../resizeTarget";

describe("billResult", () => {
  it("formats the bill date", () => {
    expect(formatBillDate("2026-11-22")).toBe("22/11/2026");
  });
  it("maps the bill date to that local day with the current time of day", () => {
    const now = new Date(2026, 10, 25, 14, 30, 5);
    expect(billDateToLocal("2026-11-22", now)).toEqual(new Date(2026, 10, 22, 14, 30, 5));
    expect(billDateToLocal(null, now)).toBe(now);
    expect(billDateToLocal("garbage", now)).toBe(now);
    expect(billDateToLocal("2026-02-31", now)).toBe(now);
  });
});

describe("resizeTarget", () => {
  it("shrinks a landscape image by width", () => expect(resizeTarget(4000, 3000)).toEqual({ width: 1600 }));
  it("shrinks a portrait image by height", () => expect(resizeTarget(3000, 4000)).toEqual({ height: 1600 }));
  it("never enlarges", () => {
    expect(resizeTarget(800, 600)).toBeNull();
    expect(resizeTarget(1600, 1000)).toBeNull();
  });
});
