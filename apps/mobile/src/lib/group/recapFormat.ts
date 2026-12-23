import { vi } from "@/i18n/vi";
import { chartColors } from "@/theme/tokens";

/** "Chủ nhật, 20/12". Never "Hôm nay": the image is read on other days too. */
export function formatRecapDay(day: string): string {
  const [, m, d] = day.split("-");
  return `${vi.history.weekdays[new Date(`${day}T00:00:00Z`).getUTCDay()]}, ${d}/${m}`;
}

const FIXED: Record<string, string> = {
  "Lưu trú": chartColors[0],
  "Ăn uống": chartColors[1],
  "Di chuyển": chartColors[2],
};

/** Bar colours from the design: three fixed categories, `chartColors[3]` for the first other one, then `rest`. */
export function recapCategoryColors(names: string[], rest: string): string[] {
  let fourthUsed = false;
  return names.map((raw) => {
    const name = raw.normalize("NFC").trim();
    if (FIXED[name]) return FIXED[name];
    if (fourthUsed || name === "Khác") return rest;
    fourthUsed = true;
    return chartColors[3];
  });
}
