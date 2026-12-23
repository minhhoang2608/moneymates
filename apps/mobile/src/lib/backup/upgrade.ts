import { FORMAT_VERSION } from "./format";
import type { BackupSnapshot } from "./snapshot";

export type Upgrader = (snapshot: BackupSnapshot) => BackupSnapshot;

/** `UPGRADERS[v]` turns a version-v snapshot into version v+1. Empty while v1 is the current version. */
export const UPGRADERS: Record<number, Upgrader> = {};

export function upgradeSnapshot(
  snapshot: BackupSnapshot,
  fromVersion: number,
  upgraders: Record<number, Upgrader> = UPGRADERS,
  target: number = FORMAT_VERSION,
): BackupSnapshot {
  if (!Number.isInteger(fromVersion) || fromVersion < 1) throw new Error("invalid backup version");
  if (fromVersion > target) throw new Error("backup version is newer than supported");
  let current = snapshot;
  for (let v = fromVersion; v < target; v++) {
    const step = upgraders[v];
    if (!step) throw new Error(`no upgrader for backup version ${v}`);
    current = step(current);
  }
  return current;
}
