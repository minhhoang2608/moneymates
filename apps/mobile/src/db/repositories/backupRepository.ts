import { getTableColumns, getTableName, sql } from "drizzle-orm";
import type { SQLiteTable } from "drizzle-orm/sqlite-core";

import { yieldToEventLoop } from "../../lib/backup/crypto";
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

export interface RestoreOptions {
  /** Rows written so far out of the total, after every chunk. */
  onProgress?: (done: number, total: number) => void;
}

interface Statement {
  run(params: unknown[]): Promise<void>;
  finalize(): Promise<void>;
}
interface Tx {
  all(sql: string, params: unknown[]): Promise<unknown[]>;
  run(sql: string, params: unknown[]): Promise<void>;
  prepare(sql: string): Promise<Statement>;
}
type Exec = (task: (tx: Tx) => Promise<void>) => Promise<void>;

/** Runs `task` all-or-nothing on the raw sqlite client: expo-sqlite (async, off-thread) or better-sqlite3 (tests). */
function execFor(client: any): Exec | null {
  if (typeof client.withExclusiveTransactionAsync === "function") {
    return (task) =>
      client.withExclusiveTransactionAsync((txn: any) =>
        task({
          all: (sqlText, params) => txn.getAllAsync(sqlText, params),
          run: async (sqlText, params) => void (await txn.runAsync(sqlText, params)),
          prepare: async (sqlText) => {
            const st = await txn.prepareAsync(sqlText);
            return {
              run: async (params) => void (await (await st.executeAsync(params)).resetAsync()),
              finalize: () => st.finalizeAsync(),
            };
          },
        }),
      );
  }
  if (typeof client.prepare === "function" && typeof client.transaction === "function") {
    return async (task) => {
      // better-sqlite3 transactions are synchronous: the task never awaits real I/O, so drive it by hand.
      client.exec("begin");
      try {
        await task({
          all: async (sqlText, params) => client.prepare(sqlText).all(...params),
          run: async (sqlText, params) => void client.prepare(sqlText).run(...params),
          prepare: async (sqlText) => {
            const st = client.prepare(sqlText);
            return { run: async (params) => void st.run(...params), finalize: async () => {} };
          },
        });
        client.exec("commit");
      } catch (e) {
        if (client.inTransaction) client.exec("rollback");
        throw e;
      }
    };
  }
  return null;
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
     *
     * Rows go in through one prepared statement per table and chunk size, with a flat params array per chunk. On
     * expo-sqlite the SQL runs off the JS thread (exclusive async transaction) and the JS thread yields per chunk.
     */
    async restoreSnapshot(
      snapshot: BackupSnapshot,
      formatVersion: number = FORMAT_VERSION,
      opts: RestoreOptions = {},
    ): Promise<void> {
      const upgraded = upgradeSnapshot(snapshot, formatVersion);
      validate(upgraded);
      const data = upgraded.tables;
      const total = BACKUP_TABLES.reduce((n, name) => n + ((data[name] as unknown[] | undefined)?.length ?? 0), 0);
      let done = 0;
      opts.onProgress?.(0, total);

      const client = (db as any).$client;
      const exec: Exec | null = client ? execFor(client) : null;
      if (!exec) throw new Error("restoreSnapshot needs a sqlite client");

      await exec(async (tx) => {
        const kept = (await tx.all("select * from app_setting where key = ? and deleted_at is null", [
          LAST_BACKUP_KEY,
        ])) as BackupRow[];

        for (const name of [...BACKUP_TABLES].reverse()) await tx.run(`delete from ${q(name)}`, []);

        for (const name of BACKUP_TABLES) {
          const table = TABLES[name];
          const rows = (data[name] ?? []) as BackupRow[];
          if (!table || rows.length === 0) continue;
          const columns = Object.values(getTableColumns(table))
            .map((c) => c.name)
            .filter((c) => rows.some((r) => r[c] !== undefined));
          if (columns.length === 0) continue;
          const chunkSize = Math.max(1, Math.floor(MAX_VARIABLES / columns.length));
          const head = `insert into ${q(name)} (${columns.map(q).join(", ")}) values `;
          const tuple = `(${columns.map(() => "?").join(", ")})`;
          const statements = new Map<number, Statement>();
          try {
            for (let i = 0; i < rows.length; i += chunkSize) {
              const n = Math.min(chunkSize, rows.length - i);
              let stmt = statements.get(n);
              if (!stmt) {
                stmt = await tx.prepare(head + Array(n).fill(tuple).join(", "));
                statements.set(n, stmt);
              }
              const params: unknown[] = new Array(n * columns.length);
              let k = 0;
              for (let r = i; r < i + n; r++) {
                const row = rows[r]!;
                for (const c of columns) params[k++] = row[c] === undefined ? null : row[c];
              }
              await stmt.run(params);
              done += n;
              opts.onProgress?.(done, total);
              await yieldToEventLoop();
            }
          } finally {
            for (const stmt of statements.values()) await stmt.finalize();
          }
        }

        await tx.run("delete from app_setting where key = ?", [LAST_BACKUP_KEY]);
        for (const row of kept) {
          await tx.run(
            "insert into app_setting (id, created_at, updated_at, deleted_at, owner_id, key, value) values (?, ?, ?, ?, ?, ?, ?)",
            [row.id, row.created_at, row.updated_at, row.deleted_at ?? null, row.owner_id ?? null, row.key, row.value],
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
