import { eq } from "drizzle-orm";
import type { SQLiteTable } from "drizzle-orm/sqlite-core";

import { expenseShares, groupMembers, groups, settlementPayments, transactions } from "../schema";
import type { AnyDb } from "../seed";
import { buildPerfDataset, type PerfDataset } from "./perfDataset";

/** Rows per INSERT: far below SQLite's bound-variable limit for the widest table. */
const CHUNK = 200;

/**
 * Writes the performance data set into a migrated database in one transaction. Seeding an already seeded database
 * changes nothing and returns `false`. For tests, `npm run perf:seed` and the E2E build only.
 */
export async function seedPerfData(db: AnyDb, data: PerfDataset = buildPerfDataset()): Promise<boolean> {
  const existing = await db.select({ id: groups.id }).from(groups).where(eq(groups.id, data.groups[0].id!));
  if (existing.length > 0) return false;
  const tables: [SQLiteTable, Record<string, unknown>[]][] = [
    [groups, data.groups],
    [groupMembers, data.members],
    [transactions, data.transactions],
    [expenseShares, data.shares],
    [settlementPayments, data.settlements],
  ];
  // Same sync transaction shape as the repositories: expo-sqlite and better-sqlite3 are both sync drivers.
  (db as any).transaction((tx: any) => {
    for (const [table, rows] of tables) {
      for (let i = 0; i < rows.length; i += CHUNK) {
        tx.insert(table)
          .values(rows.slice(i, i + CHUNK))
          .run();
      }
    }
  });
  return true;
}
