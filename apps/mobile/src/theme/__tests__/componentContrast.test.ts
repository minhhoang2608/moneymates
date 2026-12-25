import { contrastRatio } from "../contrast";
import { brand, camera, darkColors, lightColors, pastels } from "../tokens";

describe.each([
  ["light", lightColors],
  ["dark", darkColors],
] as const)("%s component contrast", (scheme, c) => {
  it("GradientButton text reads on both gradient stops", () => {
    expect(contrastRatio(c.onPrimary, brand.gradient.from)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(c.onPrimary, brand.gradient.to)).toBeGreaterThanOrEqual(4.5);
  });
  it("chips, cards and toasts", () => {
    expect(contrastRatio(c.text, c.surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(c.textMuted, c.surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(c.primary, c.primarySoft)).toBeGreaterThanOrEqual(4.5);
    const toastBg = scheme === "dark" ? c.surface : c.text;
    const toastText = scheme === "dark" ? c.text : c.onPrimary;
    expect(contrastRatio(toastText, toastBg)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(darkColors.primary, toastBg)).toBeGreaterThanOrEqual(4.5);
  });
  it("every pastel pair", () => {
    for (const p of Object.values(pastels[scheme])) expect(contrastRatio(p.fg, p.bg)).toBeGreaterThanOrEqual(4.5);
  });
});

describe("scan screen scrim", () => {
  // Worst case: a pure white camera image under the scrim.
  const a = camera.scrimOpacity;
  const ch = Math.round(255 * (1 - a));
  const hex = ch.toString(16).padStart(2, "0");
  const blended = `#${hex}${hex}${hex}`;
  it("hint, title and link stay readable over white", () => {
    expect(contrastRatio(camera.muted, blended)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(camera.text, blended)).toBeGreaterThanOrEqual(4.5);
  });
});
