import * as DocumentPicker from "expo-document-picker";
import { Directory, File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";

import { e2ePickBackup, e2eShareBackup } from "@/e2e/backupFiles";
import { isE2E } from "@/e2e/isE2E";

const pad = (n: number) => String(n).padStart(2, "0");

export function backupFileName(at: Date): string {
  const d = `${at.getFullYear()}${pad(at.getMonth() + 1)}${pad(at.getDate())}`;
  return `moneymates-${d}-${pad(at.getHours())}${pad(at.getMinutes())}.mmbk`;
}

/** Writes the file to the cache, opens the share sheet and always deletes the cache file afterwards. */
export async function shareBackupFile(bytes: Uint8Array, createdAt: Date): Promise<void> {
  if (isE2E()) return e2eShareBackup(bytes);
  const dir = new Directory(Paths.cache, "backup");
  dir.create({ idempotent: true });
  const file = new File(dir, backupFileName(createdAt));
  try {
    file.create({ overwrite: true });
    file.write(bytes);
    await Sharing.shareAsync(file.uri, { mimeType: "application/octet-stream", dialogTitle: "MoneyMates" });
  } finally {
    try {
      file.delete();
    } catch {
      // already gone
    }
  }
}

export class BackupPickError extends Error {
  constructor(public kind: "picker_unavailable" | "read_failed") {
    super(kind);
    this.name = "BackupPickError";
  }
}

/** Opens the document picker. Null when cancelled. The chosen document is read in place and never deleted. */
export async function pickBackupFile(): Promise<Uint8Array | null> {
  if (isE2E()) return e2ePickBackup();
  let res: DocumentPicker.DocumentPickerResult;
  try {
    res = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: false, type: "*/*" });
  } catch {
    throw new BackupPickError("picker_unavailable");
  }
  if (res.canceled || !res.assets?.[0]) return null;
  try {
    return await new File(res.assets[0].uri).bytes();
  } catch {
    throw new BackupPickError("read_failed");
  }
}
