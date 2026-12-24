import { getTableColumns, getTableName, sql, type SQL } from "drizzle-orm";
import type { SQLiteTable } from "drizzle-orm/sqlite-core";

import { FORMAT_VERSION, upgradeSnapshot, BACKUP_TABLES, type BackupRow, type BackupSnapshot } from "../../lib/backup";
import { nowUtc } from "../columns";
import journal from "../migrations/meta/_journal.json";
import * as schema from "../schema";
import type { AnyDb } from "../seed";
import { createAppSettingRepository } from "./appSettingRepository";

export const LAST_BACKUP_KEY = "last_backup_at";
/** SQLite binds at most 999 variables per statement on older builds. */
const MAX_VARIABLES = 999;

const TABLES: Record<string, SQLiteTable> = {};
for (const value of Object.values(schema)) {
  try {
    TABLES[getTableName(value as SQLiteTable)] = value as SQLiteTable;
  } catch {
    // not a table
  }
}

const q = (name: string) => `"${name.replace(/"/g, '""')}"`;

function currentSchemaVersion(): string {
  const entries = journal.entries;
  return entries[entries.length - 1]?.tag ?? "0012_category_spelling";
}

function validate(snapshot: BackupSnapshot): void {
  const tables = snapshot?.tables as unknown;
  if (!tables || typeof tables !== "object") throw new Error("invalid backup: tables missing");
  for (const name of BACKUP_TABLES) {
    const rows = (tables as Record<string, unknown>)[name];
    if (rows !== undefined && !Array.isArray(rows)) throw new Error(`invalid backup: table ${name}`);
  }
}

export function createBackupRepository(db: AnyDb) {
  const settings = createAppSettingRepository(db);

  return {
    /**
     * Every table as raw rows, including soft-deleted rows and hidden personal transactions. Rows are in insertion
     * order: members, shares and payments are listed by `rowid`, and a restore inserts them in this order.
     */
    async exportSnapshot(): Promise<BackupSnapshot> {
      const tables: Record<string, BackupRow[]> = {};
      for (const name of BACKUP_TABLES) {
        tables[name] = (await (db as any).all(sql.raw(`select * from ${q(name)} order by rowid`))) as BackupRow[];
      }
      return { schemaVersion: currentSchemaVersion(), tables };
    },

    /**
     * Replaces all data with the snapshot in one transaction. Older snapshots are upgraded first; any failure
     * rolls back and rethrows, leaving the database untouched. The device's `last_backup_at` is kept.
     */
    async restoreSnapshot(snapshot: BackupSnapshot, formatVersion: number = FORMAT_VERSION): Promise<void> {
      const upgraded = upgradeSnapshot(snapshot, formatVersion);
      validate(upgraded);
      const data = upgraded.tables;

      (db as any).transaction((tx: any) => {
        const kept = tx.all(
          sql`select * from app_setting where key = ${LAST_BACKUP_KEY} and deleted_at is null`,
        ) as BackupRow[];

        for (const name of [...BACKUP_TABLES].reverse()) tx.run(sql.raw(`delete from ${q(name)}`));

        for (const name of BACKUP_TABLES) {
          const table = TABLES[name];
          const rows = (data[name] ?? []) as BackupRow[];
          if (!table || rows.length === 0) continue;
          const columns = Object.values(getTableColumns(table)).map((c) => c.name);
          const CHUNK = Math.max(1, Math.floor(MAX_VARIABLES / columns.length));
          for (let i = 0; i < rows.length; i += CHUNK) {
            const chunk = rows.slice(i, i + CHUNK);
            const present = columns.filter((c) => chunk.some((r) => r[c] !== undefined));
            if (present.length === 0) continue;
            const tuples: SQL[] = chunk.map(
              (r) =>
                sql`(${sql.join(
                  present.map((c) => sql`${r[c] === undefined ? null : r[c]}`),
                  sql`, `,
                )})`,
            );
            tx.run(
              sql`insert into ${sql.raw(q(name))} (${sql.raw(present.map(q).join(", "))}) values ${sql.join(tuples, sql`, `)}`,
            );
          }
        }

        tx.run(sql`delete from app_setting where key = ${LAST_BACKUP_KEY}`);
        for (const row of kept) {
          tx.run(
            sql`insert into app_setting (id, created_at, updated_at, deleted_at, owner_id, key, value) values (${row.id}, ${row.created_at}, ${row.updated_at}, ${row.deleted_at ?? null}, ${row.owner_id ?? null}, ${row.key}, ${row.value})`,
          );
        }
      });
    },

    getLastBackupAt(): Promise<string | null> {
      return settings.get<string>(LAST_BACKUP_KEY);
    },

    /** Call after the backup file was written. */
    recordBackup(at: string = nowUtc()): Promise<void> {
      return settings.set(LAST_BACKUP_KEY, at);
    },
  };
}

export type BackupRepository = ReturnType<typeof createBackupRepository>;
