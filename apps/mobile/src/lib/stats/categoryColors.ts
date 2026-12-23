import { chartColors } from "@/theme/tokens";

const FIXED: Record<string, string> = {
  "Lưu trú": chartColors[0],
  "Ăn uống": chartColors[1],
  "Di chuyển": chartColors[2],
};

/** Category colours from the design: three fixed categories, `chartColors[3]` for the first other one, then `rest`. */
export function categoryChartColors(names: string[], rest: string): string[] {
  let fourthUsed = false;
  return names.map((raw) => {
    const name = raw.normalize("NFC").trim();
    if (FIXED[name]) return FIXED[name];
    if (fourthUsed || name === "Khác") return rest;
    fourthUsed = true;
    return chartColors[3];
  });
}
