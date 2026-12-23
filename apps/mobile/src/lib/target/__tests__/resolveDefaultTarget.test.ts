import { isGroupEnded, vnToday } from "../clock";
import { resolveDefaultTarget } from "../resolveDefaultTarget";
import type { LastUsed } from "../types";
import { NOW, grp, hoursAgo } from "../testFixtures";

const dalat = grp("dl", "Đà Lạt");
const used = (h: number | string, id = "dl"): LastUsed => ({
  target: { groupId: id },
  at: typeof h === "number" ? hoursAgo(h) : h,
});
const resolve = (lastUsed: LastUsed, groups = [dalat], fromGroupId?: string) =>
  resolveDefaultTarget({ lastUsed, groups, now: NOW, fromGroupId });
const none = { kind: "none" };

describe("resolveDefaultTarget", () => {
  it("uses the last-used group within 24h", () => {
    expect(resolve(used(2))).toMatchObject({ kind: "group", groupId: "dl", ended: false });
  });
  it("has no 24h limit: an old last-used group is still the default", () => {
    expect(resolve(used(500))).toMatchObject({ kind: "group", groupId: "dl" });
  });
  it("is none when the group ended yesterday (VN) and nothing else is active", () => {
    expect(resolve(used(2), [grp("dl", "x", { end_date: "2026-12-09" })])).toEqual(none);
  });
  it("keeps a group ending today", () => {
    expect(resolve(used(2), [grp("dl", "x", { end_date: "2026-12-10" })])).toMatchObject({ kind: "group" });
  });
  it("skips an ended last-used group and picks the newest active group", () => {
    const ended = grp("e", "Ended", { end_date: "2026-01-01" });
    expect(resolve(used(2, "e"), [ended, dalat])).toMatchObject({ groupId: "dl" });
  });
  it("is none with no groups; a legacy personal last use never resolves", () => {
    expect(resolve(null, [])).toEqual(none);
    expect(resolve({ target: "personal", at: hoursAgo(1) }, [])).toEqual(none);
  });
  it("legacy personal last use or unknown group falls back to the newest active group", () => {
    expect(resolve({ target: "personal", at: hoursAgo(1) })).toMatchObject({ groupId: "dl" });
    expect(resolve(used(1, "gone"))).toMatchObject({ groupId: "dl" });
  });
  it("fromGroupId wins over a fresh last-used group, and when last use is missing or stale", () => {
    const other = grp("o", "Other");
    const groups = [dalat, other];
    expect(resolve(used(1), groups, "o")).toMatchObject({ groupId: "o" });
    expect(resolve(null, groups, "o")).toMatchObject({ groupId: "o" });
    expect(resolve(used(100, "o"), groups, "o")).toMatchObject({ groupId: "o" });
  });
  it("fromGroupId wins even for an ended group; unknown id falls back", () => {
    const ended = grp("e", "Ended", { end_date: "2026-01-01" });
    expect(resolve(null, [ended], "e")).toMatchObject({ groupId: "e", ended: true });
    expect(resolve(null, [dalat], "missing")).toMatchObject({ groupId: "dl" });
  });
});

describe("resolveDefaultTarget with recent map", () => {
  const hagiang = grp("hg", "Hà Giang", { end_date: "2026-01-01" });
  const byGroup = (e: [string, string][]) => new Map(e);
  const run = (m: Map<string, string>, groups = [dalat, hagiang], fromGroupId?: string) =>
    resolveDefaultTarget({ lastUsed: null, lastUsedByGroup: m, groups, now: NOW, fromGroupId });

  it("Đà Lạt wins when Hà Giang (ended) was used more recently", () => {
    expect(
      run(
        byGroup([
          ["dl", hoursAgo(50)],
          ["hg", hoursAgo(1)],
        ]),
      ),
    ).toMatchObject({ groupId: "dl" });
  });
  it("picks the most recently used active group", () => {
    const hue = grp("h", "Huế");
    expect(
      run(
        byGroup([
          ["dl", hoursAgo(10)],
          ["h", hoursAgo(2)],
        ]),
        [dalat, hue],
      ),
    ).toMatchObject({ groupId: "h" });
  });
  it("only ended groups gives none; explicit group context wins even if ended", () => {
    expect(run(byGroup([["hg", hoursAgo(1)]]), [hagiang])).toEqual(none);
    expect(run(byGroup([["dl", hoursAgo(1)]]), [dalat, hagiang], "hg")).toMatchObject({ groupId: "hg", ended: true });
  });
});

describe("vnToday / isGroupEnded", () => {
  it("rolls to the next day at 17:00 UTC", () => {
    expect(vnToday(new Date("2026-12-09T17:30:00Z"))).toBe("2026-12-10");
    expect(vnToday(new Date("2026-12-09T16:59:00Z"))).toBe("2026-12-09");
    expect(isGroupEnded({ end_date: "2026-12-09" }, new Date("2026-12-09T17:30:00Z"))).toBe(true);
    expect(isGroupEnded({ end_date: null }, NOW)).toBe(false);
  });
});
