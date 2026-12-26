import * as DocumentPicker from "expo-document-picker";
import { Directory, File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";

import { e2ePickBackup, e2eSaveBackup } from "@/e2e/backupFiles";
import { isE2E } from "@/e2e/isE2E";
import { loadBackupSave } from "../../../modules/backup-save";

const pad = (n: number) => String(n).padStart(2, "0");

export function backupFileName(at: Date): string {
  const d = `${at.getFullYear()}${pad(at.getMonth() + 1)}${pad(at.getDate())}`;
  return `moneymates-${d}-${pad(at.getHours())}${pad(at.getMinutes())}.mmbk`;
}

export type CachedBackup = { uri: string; path: string; name: string; bytes?: Uint8Array };

export class BackupSaveError extends Error {
  constructor(public kind: "unavailable" | "write_failed") {
    super(kind);
    this.name = "BackupSaveError";
  }
}

function backupDir(): Directory {
  return new Directory(Paths.cache, "backup");
}

/** Writes the encrypted bytes to cache/backup/. Only the bytes reach the file, never the password. */
export function writeBackupCache(bytes: Uint8Array, createdAt: Date): CachedBackup {
  const name = backupFileName(createdAt);
  if (isE2E()) return { uri: `e2e://${name}`, path: `e2e://${name}`, name, bytes };
  const dir = backupDir();
  dir.create({ idempotent: true });
  const file = new File(dir, name);
  file.create({ overwrite: true });
  file.write(bytes);
  return { uri: file.uri, path: file.uri, name };
}

/** Opens the share sheet for a cached file. Does not delete it: the user may still save it too. */
export async function shareCachedBackup(file: CachedBackup): Promise<void> {
  if (isE2E()) return;
  await Sharing.shareAsync(file.uri, { mimeType: "application/octet-stream", dialogTitle: "MoneyMates" });
}

/** Opens the system "save as" page (Android). "cancelled" when the user backs out. */
export async function saveCachedBackup(file: CachedBackup): Promise<"saved" | "cancelled"> {
  if (isE2E()) {
    if (file.bytes) e2eSaveBackup(file.bytes);
    return "saved";
  }
  const native = loadBackupSave();
  if (!native) throw new BackupSaveError("unavailable");
  try {
    return await native.saveAs(file.path, file.name);
  } catch (e) {
    const code = (e as { code?: string } | null)?.code;
    throw new BackupSaveError(code === "unavailable" ? "unavailable" : "write_failed");
  }
}

export function deleteCachedBackup(file: CachedBackup): void {
  if (isE2E()) return;
  try {
    new File(file.uri).delete();
  } catch {
    // already gone
  }
}

/** Deletes everything in cache/backup/. Called at app start, in case a run was killed with a file left. */
export function clearBackupCache(): void {
  if (isE2E()) return;
  try {
    const dir = backupDir();
    dir.delete();
  } catch {
    // nothing to clear
  }
}

/** iOS: writes the file, opens the share sheet and always deletes the cache file afterwards. */
export async function shareBackupFile(bytes: Uint8Array, createdAt: Date): Promise<void> {
  if (isE2E()) return e2eSaveBackup(bytes);
  const file = writeBackupCache(bytes, createdAt);
  try {
    await shareCachedBackup(file);
  } finally {
    deleteCachedBackup(file);
  }
}

export class BackupPickError extends Error {
  constructor(public kind: "picker_unavailable" | "read_failed") {
    super(kind);
    this.name = "BackupPickError";
  }
}

let pickSeq = 0;

/**
 * Opens the document picker. Null when cancelled. The chosen document is read in place and never deleted.
 * A pick abandoned without a result (Home, relaunch) is settled as cancelled by patches/expo-document-picker;
 * a late result from an older pick is ignored here.
 */
export async function pickBackupFile(): Promise<Uint8Array | null> {
  if (isE2E()) return e2ePickBackup();
  const seq = ++pickSeq;
  let res: DocumentPicker.DocumentPickerResult;
  try {
    res = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: false, type: "*/*" });
  } catch {
    throw new BackupPickError("picker_unavailable");
  }
  if (seq !== pickSeq || res.canceled || !res.assets?.[0]) return null;
  try {
    return await new File(res.assets[0].uri).bytes();
  } catch {
    throw new BackupPickError("read_failed");
  }
}
