import { newId } from "../ids";
import type Database from "better-sqlite3";

/** Bulk-inserts `count` group expenses, each split equally into `memberIds`, for performance tests. */
export function seedGroupExpenses(
  sqlite: Database.Database,
  opts: { groupId: string; memberIds: string[]; categoryId: string; count: number },
) {
  const now = "2026-11-01T00:00:00.000Z";
  const insertTxn = sqlite.prepare(
    "insert into transactions (id, created_at, updated_at, type, amount, currency, category_id, note, occurred_at, money_source, source, group_id) values (?,?,?,?,?,?,?,?,?,?,?,?)",
  );
  const insertShare = sqlite.prepare(
    "insert into expense_shares (id, created_at, updated_at, transaction_id, member_id, amount) values (?,?,?,?,?,?)",
  );
  sqlite.transaction(() => {
    for (let i = 0; i < opts.count; i++) {
      const id = newId();
      const day = String((i % 28) + 1).padStart(2, "0");
      insertTxn.run(
        id,
        now,
        now,
        "expense",
        300_000,
        "VND",
        opts.categoryId,
        "",
        `2026-11-${day}T03:00:00.000Z`,
        "",
        "manual",
        opts.groupId,
      );
      const share = Math.floor(300_000 / opts.memberIds.length);
      for (const m of opts.memberIds) insertShare.run(newId(), now, now, id, m, share);
    }
  })();
}
