import { buildMonthSummary, dayBounds, monthChangeBp } from "../homeCalendar";

describe("home calendar helpers", () => {
  it("monthChangeBp: +30% = 3000 bp, null when last month is 0", () => {
    expect(monthChangeBp(1300000, 1000000)).toBe(3000);
    expect(monthChangeBp(700000, 1000000)).toBe(-3000);
    expect(monthChangeBp(5, 0)).toBeNull();
  });
  it("buildMonthSummary flags >20%", () => {
    expect(buildMonthSummary(1300000, 1000000, 0)).toMatchObject({ changeBp: 3000, alert: "up" });
    expect(buildMonthSummary(0, 0, 0)).toMatchObject({ changeBp: null, alert: "none" });
  });
  it("dayBounds is UTC+7", () => {
    expect(dayBounds("2026-12-05")).toEqual({ from: "2026-12-04T17:00:00.000Z", to: "2026-12-05T17:00:00.000Z" });
  });
});
