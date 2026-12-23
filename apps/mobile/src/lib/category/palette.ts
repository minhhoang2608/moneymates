import type { PastelName, PastelPair, ThemeTokens } from "../../theme/tokens";

/** Every colour a category can store (picked in v1) and its closest v1.1 pastel pair. Grey ("Khác") has none. */
const TILES: readonly { color: string; tone: PastelName | null }[] = [
  { color: "#0E7C66", tone: "green" },
  { color: "#A0561A", tone: "orange" },
  { color: "#5E3FA8", tone: "violet" },
  { color: "#245E94", tone: "blue" },
  { color: "#9D174D", tone: "pink" },
  { color: "#7A4300", tone: "yellow" },
  { color: "#075985", tone: "sky" },
  { color: "#A3161A", tone: "red" },
  { color: "#4B5563", tone: null },
  { color: "#6B4423", tone: "sand" },
  { color: "#3F6212", tone: "green" },
];

export const CATEGORY_COLORS: readonly string[] = TILES.map((t) => t.color);

/** Pastel pair name for a stored category colour; null means the neutral tile. */
export function categoryTone(color: string | undefined): PastelName | null {
  return TILES.find((t) => t.color.toLowerCase() === color?.toLowerCase())?.tone ?? null;
}

/** Tile and initials colours of a category in the active theme; neutral for "Khác" and unknown colours. */
export function categoryTileColors(color: string | undefined, theme: ThemeTokens): PastelPair {
  const tone = categoryTone(color);
  return tone ? theme.pastels[tone] : { bg: theme.colors.segmentBg, fg: theme.colors.textMuted };
}
