import { findBareMentions, matchGroupsByName, shortGroupName, splitGroupPrefix } from "../groupDetect";

const g = (id: string, name: string) => ({ id, name, members: [] });

describe("groupDetect", () => {
  it("strips date suffixes", () => {
    expect(shortGroupName("Long An 01/2027")).toBe("Long An");
    expect(shortGroupName("Đà Lạt")).toBe("Đà Lạt");
  });
  it("splits the prefix clause", () => {
    expect(splitGroupPrefix("Trip Long An, An trả lẩu 800k")).toEqual({
      mentioned: "Long An",
      rest: "An trả lẩu 800k",
    });
    expect(splitGroupPrefix("An trả lẩu 800k")).toBeNull();
  });
  it("matches accent-insensitively", () => {
    const groups = [g("1", "Đà Lạt 12/2026"), g("2", "Long An")];
    expect(matchGroupsByName(groups, "da lat").map((x) => x.id)).toEqual(["1"]);
    expect(matchGroupsByName(groups, "Huế")).toEqual([]);
  });
  it("finds whole-token mentions only", () => {
    const groups = [g("2", "Long An")];
    expect(findBareMentions(groups, "đi Long An 200k")).toHaveLength(1);
    expect(findBareMentions(groups, "long hạn")).toHaveLength(0);
  });
});
