import { buildMonthGrid, currentVnMonth, shiftMonth, vnToday } from "../calendarGrid";

describe("calendarGrid", () => {
  it("December 2026 starts on a Tuesday: one blank, 31 days", () => {
    expect(buildMonthGrid(2026, 12)).toEqual({ blanks: 1, days: 31 });
  });
  it("a Monday start has no blanks, a Sunday start has six", () => {
    expect(buildMonthGrid(2026, 6)).toEqual({ blanks: 0, days: 30 }); // 1 Jun 2026 is a Monday
    expect(buildMonthGrid(2026, 2)).toEqual({ blanks: 6, days: 28 }); // 1 Feb 2026 is a Sunday
  });
  it("February 2028 is a leap month", () => {
    expect(buildMonthGrid(2028, 2).days).toBe(29);
  });
  it("shiftMonth rolls the year over in both directions", () => {
    expect(shiftMonth({ year: 2026, month: 12 }, 1)).toEqual({ year: 2027, month: 1 });
    expect(shiftMonth({ year: 2027, month: 1 }, -1)).toEqual({ year: 2026, month: 12 });
    expect(shiftMonth({ year: 2026, month: 5 }, -17)).toEqual({ year: 2024, month: 12 });
  });
  it("uses Vietnam time for today", () => {
    expect(vnToday(new Date("2026-12-31T17:30:00Z"))).toEqual({ year: 2027, month: 1, day: 1 });
    expect(currentVnMonth(new Date("2026-12-23T05:00:00Z"))).toEqual({ year: 2026, month: 12 });
  });
});
