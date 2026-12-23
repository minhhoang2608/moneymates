import { mergeRecent, recordPick } from "../recent";

describe("recent", () => {
  it("mergeRecent takes the later time per group", () => {
    const m = mergeRecent(
      new Map([
        ["a", "2026-12-01T00:00:00Z"],
        ["b", "2026-12-05T00:00:00Z"],
      ]),
      { a: "2026-12-02T00:00:00Z", b: "2026-12-01T00:00:00Z", c: "2026-12-03T00:00:00Z" },
    );
    expect(Object.fromEntries(m)).toEqual({
      a: "2026-12-02T00:00:00Z",
      b: "2026-12-05T00:00:00Z",
      c: "2026-12-03T00:00:00Z",
    });
  });
  it("recordPick returns a new map with the pick time", () => {
    const before = { a: "2026-12-01T00:00:00Z" };
    const after = recordPick(before, "b", new Date("2026-12-09T00:00:00Z"));
    expect(after).toEqual({ a: "2026-12-01T00:00:00Z", b: "2026-12-09T00:00:00.000Z" });
    expect(before).toEqual({ a: "2026-12-01T00:00:00Z" });
  });
});
