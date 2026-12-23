import {
  defaultFilters,
  emptyFilters,
  isFiltered,
  monthBounds,
  parseHistoryParams,
  recentMonths,
  toTransactionFilter,
} from "../filter";

describe("history filters", () => {
  it("month bounds are the UTC instants of VN month starts", () => {
    expect(monthBounds("2026-11")).toEqual({ from: "2026-10-31T17:00:00.000Z", to: "2026-11-30T17:00:00.000Z" });
    expect(monthBounds("2026-12")).toEqual({ from: "2026-11-30T17:00:00.000Z", to: "2026-12-31T17:00:00.000Z" });
  });

  it("maps filters to a repository filter and skips empty ones", () => {
    expect(toTransactionFilter(emptyFilters)).toEqual({ groupOnly: true });
    expect(toTransactionFilter({ ...emptyFilters, month: "2026-11", categoryId: "c", search: "phở" })).toEqual({
      groupOnly: true,
      from: "2026-10-31T17:00:00.000Z",
      to: "2026-11-30T17:00:00.000Z",
      categoryId: "c",
      search: "phở",
    });
  });

  it("defaults to the current VN month and detects active filters", () => {
    const f = defaultFilters(new Date("2026-11-30T20:00:00Z")); // already Dec 1 in VN
    expect(f.month).toBe("2026-12");
    expect(isFiltered(f)).toBe(true);
    expect(isFiltered(emptyFilters)).toBe(false);
    expect(isFiltered({ ...emptyFilters, search: "  " })).toBe(false);
  });

  it("lists the last 12 months across a year boundary", () => {
    const m = recentMonths(new Date("2026-02-10T00:00:00Z"));
    expect(m).toHaveLength(12);
    expect(m.slice(0, 3)).toEqual(["2026-02", "2026-01", "2025-12"]);
    expect(m[11]).toBe("2025-03");
  });

  it("a day overrides the month and a group id is passed through", () => {
    expect(toTransactionFilter({ ...emptyFilters, month: "2026-11", day: "2026-12-05", groupId: "g" })).toEqual({
      groupOnly: true,
      from: "2026-12-04T17:00:00.000Z",
      to: "2026-12-05T17:00:00.000Z",
      groupId: "g",
    });
    expect(isFiltered({ ...emptyFilters, day: "2026-12-05" })).toBe(true);
    expect(isFiltered({ ...emptyFilters, groupId: "g" })).toBe(true);
  });

  it("parses the date route param and ignores bad input", () => {
    expect(parseHistoryParams({ date: "2026-12-05" })).toEqual({ day: "2026-12-05" });
    expect(parseHistoryParams({ date: ["2026-12-05"] })).toEqual({ day: "2026-12-05" });
    expect(parseHistoryParams({ date: "2026-02-30" })).toBeNull();
    expect(parseHistoryParams({ date: "05/12/2026" })).toBeNull();
    expect(parseHistoryParams({})).toBeNull();
  });
});
