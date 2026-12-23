import { dayKeyOf, timeOf } from "@/lib/history";

/** "HH:mm · dd/MM/yyyy" in Vietnam local time (UTC+7), for the "Thời gian" row of the receipt sheet. */
export function formatReceiptTime(isoUtc: string): string {
  const [y, m, d] = dayKeyOf(isoUtc).split("-");
  return `${timeOf(isoUtc)} · ${d}/${m}/${y}`;
}
