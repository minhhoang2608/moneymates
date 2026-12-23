import type { ParseBillResponse } from "@/api/parseBill";
import type { ApiErrorCode } from "@/api/errors";
import { vi } from "@/i18n/vi";
import { formatVnd } from "@/lib/money";

export const NO_VALUE = "—";

/** "2026-11-22" -> "22/11/2026"; anything else -> "—". */
export function formatBillDate(iso: string | null): string {
  const m = iso ? /^(\d{4})-(\d{2})-(\d{2})/.exec(iso) : null;
  return m ? `${m[3]}/${m[2]}/${m[1]}` : NO_VALUE;
}

export function billErrorMessage(code: ApiErrorCode): string {
  return vi.apiErrors[code];
}

/** Local calendar day of the bill with the current time of day; invalid or missing -> `now`. */
export function billDateToLocal(iso: string | null | undefined, now: Date): Date {
  const m = iso ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso) : null;
  if (!m) return now;
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1;
  const d = Number(m[3]);
  const out = new Date(y, mo, d, now.getHours(), now.getMinutes(), now.getSeconds());
  return out.getFullYear() === y && out.getMonth() === mo && out.getDate() === d ? out : now;
}
