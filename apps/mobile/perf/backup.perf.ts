import { buildPerfDataset } from "@/db/perf/perfDataset";
import { seedPerfData } from "@/db/perf/seedPerfData";
import { createBackupRepository } from "@/db/repositories/backupRepository";
import type { AnyDb } from "@/db/seed";
import { openTestDb } from "@/db/testing/testDb";
import { buildBackup, readBackup, type BackupStep } from "@/lib/backup";

/**
 * `npm run perf:backup` (Node, JS crypto, better-sqlite3): time per step on the plan §9 data set
 * (5,000 expenses, 30 groups of 10 people). Asserts nothing time-based; phone numbers need a real device.
 */
it("times the backup steps on the §9 data set", async () => {
  const src = openTestDb();
  await seedPerfData(src.db as unknown as AnyDb, buildPerfDataset());
  const snapshot = await createBackupRepository(src.db as unknown as AnyDb).exportSnapshot();
  const rows = Object.values(snapshot.tables).reduce((n, t) => n + t.length, 0);

  const ms: Record<string, number> = {};
  const rec = (prefix: string) => (step: BackupStep, t: number) => (ms[`${prefix} ${step}`] = t);
  const file = await buildBackup(snapshot, "matkhau123", new Date(), { onStep: rec("create") });
  const res = await readBackup(file, "matkhau123", rec("open"));
  expect(res.ok).toBe(true);
  if (!res.ok) return;

  const dst = openTestDb();
  const t0 = Date.now();
  await createBackupRepository(dst.db as unknown as AnyDb).restoreSnapshot(res.snapshot, undefined, {
    onStep: (step, t) => (ms[`restore ${step}`] = t),
  });
  ms["restore insert"] = Date.now() - t0;

  const table = Object.entries(ms).map(([k, v]) => `${k.padEnd(18)} ${String(v).padStart(7)} ms`);
  process.stdout.write(`\nfile ${(file.length / 1e6).toFixed(1)} MB, ${rows} rows\n${table.join("\n")}\n`);
}, 600000);
