import { normalizeThemePreference, resolveScheme } from "../preference";

describe("theme preference", () => {
  it("normalizes junk to auto", () => {
    expect(normalizeThemePreference(undefined)).toBe("auto");
    expect(normalizeThemePreference("blue")).toBe("auto");
    expect(normalizeThemePreference("dark")).toBe("dark");
    expect(normalizeThemePreference("light")).toBe("light");
  });

  it("resolves the scheme", () => {
    expect(resolveScheme("light", "dark")).toBe("light");
    expect(resolveScheme("dark", "light")).toBe("dark");
    expect(resolveScheme("auto", "dark")).toBe("dark");
    expect(resolveScheme("auto", "light")).toBe("light");
    expect(resolveScheme("auto", null)).toBe("light");
    expect(resolveScheme("auto", undefined)).toBe("light");
  });
});
