import { findBareMentions, matchGroupsByName, shortGroupName, findGroupPhrase } from "../groupDetect";

const g = (id: string, name: string) => ({ id, name, members: [] });

describe("groupDetect", () => {
  it("strips date suffixes", () => {
    expect(shortGroupName("Long An 01/2027")).toBe("Long An");
    expect(shortGroupName("Đà Lạt")).toBe("Đà Lạt");
  });
  it("finds an unknown group with a comma", () => {
    expect(findGroupPhrase("Trip Long An, An trả lẩu 800k", [])).toEqual({
      kind: "unknown",
      mentioned: "Long An",
      rest: "An trả lẩu 800k",
    });
    expect(findGroupPhrase("An trả lẩu 800k", [])).toBeNull();
  });
  describe("findGroupPhrase", () => {
    const groups = [g("1", "Da Lat Test"), g("2", "Nha tro")];
    const one = (t: string, id: string, rest: string, gs = groups) => {
      const r = findGroupPhrase(t, gs);
      expect(r).toMatchObject({ kind: "one", rest });
      expect((r as { group: { id: string } }).group.id).toBe(id);
    };
    it("finds the group without a comma, in any position", () => {
      one("ghi vao nhom nha tro minh tra tien dien 300k", "2", "minh tra tien dien 300k");
      one("ghi vào nhóm Nha trọ mình trả tiền điện 300k", "2", "mình trả tiền điện 300k");
      one("minh tra ve xe 60k vao nhom Da Lat Test", "1", "minh tra ve xe 60k");
      one("minh tra ve xe 60k cho nhom nha tro", "2", "minh tra ve xe 60k");
      one("Nha tro, minh tra tien dien 300k", "2", "minh tra tien dien 300k");
      one("nhom nha tro minh tra tien dien 300k", "2", "minh tra tien dien 300k");
    });
    it("accepts a shortened name after a group word", () => {
      one("minh tra ve xe 60k vao nhom Da Lat", "1", "minh tra ve xe 60k");
      one("nhóm Đà Lạt, mình trả 60k", "1", "mình trả 60k");
    });
    it("is several when a shortened name matches more groups", () => {
      const r = findGroupPhrase("nhom Da Lat minh tra 60k", [...groups, g("3", "Da Lat 2025")]);
      expect(r).toMatchObject({ kind: "several", rest: "minh tra 60k" });
      expect((r as { options: unknown[] }).options).toHaveLength(2);
    });
    it("is unknown when no group matches", () => {
      expect(findGroupPhrase("nhom Vung Tau minh tra 60k", groups)).toEqual({
        kind: "unknown",
        mentioned: "Vung Tau",
        rest: "minh tra 60k",
      });
    });
    it("ignores a prefix without a group word and generic phrases", () => {
      expect(findGroupPhrase("ve xe di Da Lat 200k", groups)).toBeNull();
      expect(findGroupPhrase("Da Lat, minh tra 60k", groups)).toBeNull();
      expect(findGroupPhrase("chia đều cả nhóm 200k", groups)).toBeNull();
      expect(findGroupPhrase("nhóm mình ăn tối 300k", groups)).toBeNull();
      expect(findGroupPhrase("cho nhóm ăn trưa 300k", groups)).toBeNull();
    });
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
