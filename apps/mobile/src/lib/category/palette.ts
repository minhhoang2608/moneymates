import { categoryTiles, colors } from "../../theme";
import type { PastelName } from "../../theme/tokens";

export const CATEGORY_COLORS: readonly string[] = categoryTiles.map((t) => t.fg);

/** Background tint for a stored foreground colour; neutral tint for unknown colours. */
export function tintFor(color: string): string {
  return categoryTiles.find((t) => t.fg.toLowerCase() === color.toLowerCase())?.bg ?? colors.divider;
}

/** Closest v1.1 pastel pair for each colour a category can store (picked in v1). Grey ("Khác") has none. */
const TONES: Record<string, PastelName> = {
  "#0e7c66": "green",
  "#a0561a": "orange",
  "#5e3fa8": "violet",
  "#245e94": "blue",
  "#9d174d": "pink",
  "#7a4300": "yellow",
  "#075985": "sky",
  "#a3161a": "red",
  "#6b4423": "sand",
  "#3f6212": "green",
};

/** Pastel pair name for a stored category colour; null means the neutral tile. */
export function categoryTone(color: string | undefined): PastelName | null {
  return TONES[color?.toLowerCase() ?? ""] ?? null;
}
