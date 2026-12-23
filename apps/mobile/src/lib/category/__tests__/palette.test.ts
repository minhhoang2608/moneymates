import { tokensFor } from "../../../theme/tokens";
import { CATEGORY_COLORS, categoryTileColors } from "../palette";

describe("categoryTileColors", () => {
  it.each(["light", "dark"] as const)("maps a stored v1 colour to its pastel pair (%s)", (scheme) => {
    const theme = tokensFor(scheme);
    expect(categoryTileColors("#0E7C66", theme)).toEqual(theme.pastels.green);
    expect(categoryTileColors("#6b4423", theme)).toEqual(theme.pastels.sand);
  });
  it.each(["light", "dark"] as const)("is neutral for Khác, unknown and missing colours (%s)", (scheme) => {
    const theme = tokensFor(scheme);
    const neutral = { bg: theme.colors.segmentBg, fg: theme.colors.textMuted };
    for (const c of ["#4B5563", "#123456", undefined]) expect(categoryTileColors(c, theme)).toEqual(neutral);
  });
  it("offers 11 colours", () => {
    expect(CATEGORY_COLORS).toHaveLength(11);
  });
});
