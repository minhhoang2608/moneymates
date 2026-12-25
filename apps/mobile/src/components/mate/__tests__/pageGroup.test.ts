import { groupIdOfPage } from "../pageGroup";

describe("groupIdOfPage", () => {
  it("finds the group of its detail page", () => {
    expect(groupIdOfPage("/group/abc")).toBe("abc");
  });
  it("finds the group of Tổng kết, recap, share and edit when ?id= is set", () => {
    for (const p of ["/group/summary", "/group/recap", "/group/share-summary", "/group/edit"])
      expect(groupIdOfPage(p, "abc")).toBe("abc");
    expect(groupIdOfPage("/group/summary", ["abc"])).toBe("abc");
  });
  it("returns null for Tạo nhóm and for other pages", () => {
    expect(groupIdOfPage("/group/edit")).toBeNull();
    expect(groupIdOfPage("/group/summary")).toBeNull();
    expect(groupIdOfPage("/groups", "abc")).toBeNull();
    expect(groupIdOfPage("/", "abc")).toBeNull();
    expect(groupIdOfPage(null, "abc")).toBeNull();
  });
});
