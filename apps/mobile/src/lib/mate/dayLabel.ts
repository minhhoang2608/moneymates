import { vi } from "../../i18n/vi";
import { shiftLocalDate } from "../stats/dayPopup";
import { toLocalDate } from "./dayWords";

/** "Hôm qua", "22/12" or "22/12/2025". Null for today. */
export function dayLabel(date: string, now: Date): string | null {
  const today = toLocalDate(now);
  if (date === today) return null;
  if (date === shiftLocalDate(today, -1)) return vi.mate.yesterday;
  const [y, m, d] = date.split("-");
  return y === today.slice(0, 4) ? `${d}/${m}` : `${d}/${m}/${y}`;
}
