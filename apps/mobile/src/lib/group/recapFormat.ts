import { vi } from "@/i18n/vi";

/** "Chủ nhật, 20/12". Never "Hôm nay": the image is read on other days too. */
export function formatRecapDay(day: string): string {
  const [, m, d] = day.split("-");
  return `${vi.history.weekdays[new Date(`${day}T00:00:00Z`).getUTCDay()]}, ${d}/${m}`;
}
