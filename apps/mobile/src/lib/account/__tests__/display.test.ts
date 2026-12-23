import { pastels, tokensFor } from "../../../theme/tokens";
import { bankTileColors, formatAccountNo } from "../display";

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

describe("bankTileColors", () => {
  it.each(["light", "dark"] as const)("uses the pastel pair of the bank in %s", (scheme) => {
    expect(bankTileColors("TPB", tokensFor(scheme))).toEqual(pastels[scheme].violet);
    expect(bankTileColors("TCB", tokensFor(scheme))).toEqual(pastels[scheme].red);
  });

  it.each(["light", "dark"] as const)("other banks use the neutral tokens in %s", (scheme) => {
    const theme = tokensFor(scheme);
    expect(bankTileColors("XYZ", theme)).toEqual({ bg: theme.colors.background, fg: theme.colors.textMuted });
  });
});
