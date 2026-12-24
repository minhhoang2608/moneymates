import { buildBackup } from "@/lib/backup";
import { makeSnapshot } from "@/lib/backup/__fixtures__/snapshot";

let lastShared: Uint8Array | null = null;

/** E2E stand-in for the share sheet and the save page: keeps the file in memory so the picker stub can hand it back. */
export async function e2eSaveBackup(bytes: Uint8Array): Promise<void> {
  lastShared = bytes;
}

/** E2E stand-in for the document picker: the last shared file, or a fixture (password "matkhau123"). */
export async function e2ePickBackup(): Promise<Uint8Array | null> {
  if (lastShared) return lastShared;
  return buildBackup(makeSnapshot(10), "matkhau123", new Date("2026-12-15T08:00:00.000Z"), { iterations: 1000 });
}

export function resetE2eBackupFiles(): void {
  lastShared = null;
}
