import { daySummary, formatDayTitle, isLocalDate, localDateToDate, shiftLocalDate } from "../dayPopup";

describe("dayPopup helpers (#547)", () => {
  it("shifts across month end, year end and leap day", () => {
    expect(shiftLocalDate("2026-12-31", 1)).toBe("2027-01-01");
    expect(shiftLocalDate("2027-01-01", -1)).toBe("2026-12-31");
    expect(shiftLocalDate("2026-03-01", -1)).toBe("2026-02-28");
    expect(shiftLocalDate("2028-02-28", 1)).toBe("2028-02-29");
    expect(shiftLocalDate("2028-03-01", -1)).toBe("2028-02-29");
  });

  it("formats the title with the weekday", () => {
    expect(formatDayTitle("2026-12-21")).toBe("Thứ Hai, 21/12");
    expect(formatDayTitle("2026-12-20")).toBe("Chủ Nhật, 20/12");
    expect(formatDayTitle("2026-12-05")).toBe("Thứ Bảy, 05/12");
  });

  it("sums my share as integers", () => {
    expect(daySummary([{ my_share: 100000 }, { my_share: 150000 }])).toEqual({ myShare: 250000, count: 2 });
    expect(daySummary([])).toEqual({ myShare: 0, count: 0 });
  });

  it("validates dates and keeps the local day (no UTC drift)", () => {
    expect(isLocalDate("2026-02-30")).toBe(false);
    expect(isLocalDate(undefined)).toBe(false);
    expect(isLocalDate("2026-12-05")).toBe(true);
    const d = localDateToDate("2026-12-05", new Date(2026, 0, 1, 0, 30));
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()]).toEqual([2026, 11, 5, 0, 30]);
  });
});
