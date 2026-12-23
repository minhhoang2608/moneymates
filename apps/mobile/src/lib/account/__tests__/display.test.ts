import { pastels, tokensFor } from "../../../theme/tokens";
import { bankTileColors, bankTint, formatAccountNo } from "../display";

describe("formatAccountNo", () => {
  it("groups digits by 4", () => {
    expect(formatAccountNo("190345676789")).toBe("1903 4567 6789");
    expect(formatAccountNo("0456789123")).toBe("0456 7891 23");
    expect(formatAccountNo("123")).toBe("123");
    expect(formatAccountNo("1234")).toBe("1234");
  });
  it("ignores spaces", () => {
    expect(formatAccountNo("1234 5678")).toBe("1234 5678");
  });
});

describe("bankTint", () => {
  it("falls back to neutral", () => {
    expect(bankTint("XYZ").fg).toBeDefined();
    expect(bankTint("TPB")).not.toEqual(bankTint("TCB"));
  });
});

describe("bankTileColors", () => {
  it("uses the design tint in light and its pastel pair in dark", () => {
    expect(bankTileColors("TPB", tokensFor("light"))).toEqual({ bg: "#F3E8FF", fg: "#6B2FB3" });
    expect(bankTileColors("TPB", tokensFor("dark"))).toEqual(pastels.dark.violet);
    expect(bankTileColors("TCB", tokensFor("dark"))).toEqual(pastels.dark.red);
  });

  it.each(["light", "dark"] as const)("other banks use the neutral tokens in %s", (scheme) => {
    const theme = tokensFor(scheme);
    expect(bankTileColors("XYZ", theme)).toEqual({ bg: theme.colors.background, fg: theme.colors.textMuted });
  });
});
