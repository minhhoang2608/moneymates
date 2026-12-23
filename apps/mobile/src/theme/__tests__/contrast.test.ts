import { contrastRatio } from "../contrast";
import { brand, darkColors, lightColors, pastels } from "../tokens";

describe("contrastRatio", () => {
  it("matches known values", () => {
    expect(contrastRatio("#000000", "#FFFFFF")).toBeCloseTo(21, 5);
    expect(contrastRatio("#123456", "#123456")).toBeCloseTo(1, 5);
  });
});

describe.each([
  ["light", lightColors],
  ["dark", darkColors],
] as const)("%s tokens", (scheme, c) => {
  const pairs: [string, string, string][] = [
    ["white on gradient start", "#FFFFFF", brand.gradient.from],
    ["white on gradient end", "#FFFFFF", brand.gradient.to],
    ["white on dangerFill", c.onPrimary, c.dangerFill],
    ["text on surface", c.text, c.surface],
    ["text on background", c.text, c.background],
    ["textMuted on surface", c.textMuted, c.surface],
    ["textMuted on background", c.textMuted, c.background],
    ["primary on surface", c.primary, c.surface],
    ["primary on background", c.primary, c.background],
    ["danger on surface", c.danger, c.surface],
    ["danger on background", c.danger, c.background],
    ["primary on primarySoft", c.primary, c.primarySoft],
    ["text on primarySoft", c.text, c.primarySoft],
    ["warningText on warningBg", c.warningText, c.warningBg],
    ...Object.entries(pastels[scheme]).map(([n, p]): [string, string, string] => [`pastel ${n}`, p.fg, p.bg]),
  ];
  it.each(pairs)("%s is at least 4.5:1", (_n, fg, bg) => {
    expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(4.5);
  });

  it("uses 6-digit upper-case hex only", () => {
    Object.values(c).forEach((v) => expect(v).toMatch(/^#[0-9A-F]{6}$/));
  });
});

it("light and dark share the same keys", () => {
  expect(Object.keys(darkColors).sort()).toEqual(Object.keys(lightColors).sort());
});
