import { cleanBuildSha, formatVersion } from "..";

describe("formatVersion", () => {
  it("AC1: puts the hash in brackets", () => {
    expect(formatVersion("1.1.0", "30d8407")).toBe("1.1.0 (30d8407)");
  });

  it("AC2: two commits give two different strings", () => {
    expect(formatVersion("1.1.0", "30d8407")).not.toBe(formatVersion("1.1.0", "3410dce"));
  });

  it.each([undefined, null, "", "  "])("AC3: %p gives the version alone", (sha) => {
    expect(formatVersion("1.1.0", sha)).toBe("1.1.0");
  });
});

describe("cleanBuildSha", () => {
  it.each(["30d8407", "0123456789ab"])("AC6: keeps %s", (sha) => {
    expect(cleanBuildSha(sha)).toBe(sha);
  });

  it("ignores the newline git prints", () => {
    expect(cleanBuildSha("30d8407\n")).toBe("30d8407");
  });

  it.each(["30d840", "0123456789abc", "30D8407", "/home/hoang", "minhhoang", "30d8407-dirty", 3084071])(
    "AC6: drops %p",
    (value) => {
      expect(cleanBuildSha(value)).toBe("");
    },
  );
});
