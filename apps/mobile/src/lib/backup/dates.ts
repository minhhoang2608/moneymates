const pad = (n: number) => String(n).padStart(2, "0");

/** dd/mm/yyyy in local time, or "" for an invalid value. */
export function formatBackupDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
}

/** dd/mm in local time, for the Cài đặt row. */
export function formatBackupShort(iso: string): string {
  return formatBackupDate(iso).slice(0, 5);
}
