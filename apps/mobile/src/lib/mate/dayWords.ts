import { normalizeToken } from "../voice/numberWords";

export type DayWordsResult = { date: string; consumed: Set<number> };

const pad = (n: number) => String(n).padStart(2, "0");

/** Local calendar day as YYYY-MM-DD. */
export function toLocalDate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function shiftDays(now: Date, days: number): string {
  return toLocalDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() - days));
}

/** A valid, non-future calendar date, or null. */
function explicitDate(now: Date, d: number, m: number, y: number): string | null {
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
  const s = toLocalDate(dt);
  return s > toLocalDate(now) ? null : s;
}

/**
 * Finds a day word ("hôm nay", "hôm qua", "hôm kia", "ngày D/M[/YYYY]") in the tokens. Returns the
 * date and the token indexes it uses, or today with nothing consumed. Invalid or future dates fall
 * back to today. Pure: `now` is injected.
 */
export function parseDayWords(tokens: readonly string[], now: Date): DayWordsResult {
  const today = toLocalDate(now);
  const shadow = tokens.map(normalizeToken);
  for (let i = 0; i + 1 < tokens.length; i++) {
    if (shadow[i] === "hom") {
      const offset = { nay: 0, qua: 1, kia: 2 }[shadow[i + 1] as "nay" | "qua" | "kia"];
      if (offset !== undefined) return { date: shiftDays(now, offset), consumed: new Set([i, i + 1]) };
    }
    if (shadow[i] === "ngay") {
      const m = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?[.,;!?]*$/.exec(tokens[i + 1]);
      if (m) {
        const y = m[3] ? parseInt(m[3], 10) : now.getFullYear();
        const date = explicitDate(now, parseInt(m[1], 10), parseInt(m[2], 10), y) ?? today;
        return { date, consumed: new Set([i, i + 1]) };
      }
    }
  }
  return { date: today, consumed: new Set() };
}
