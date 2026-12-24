/** A raw database row: column name to value. Money stays integer VND, soft-deleted rows are kept as they are. */
export type BackupRow = Record<string, unknown>;

/**
 * Every table of `src/db/schema.ts`, as raw rows. Soft-deleted rows (`deleted_at` set) and hidden personal
 * transactions (no `group_id`) are included, so a restore brings back exactly what the phone held.
 */
export interface BackupSnapshot {
  /** The database migration tag the rows were read from. */
  schemaVersion: string;
  tables: Record<string, BackupRow[]>;
}

export const BACKUP_TABLES = [
  "app_setting",
  "category",
  "profile",
  "bank_account",
  "custom_currencies",
  "groups",
  "group_members",
  "transactions",
  "expense_shares",
  "expense_bill_items",
  "settlement_payments",
  "payment_app_prefs",
  "money_sources",
  "hand_offs",
] as const;

/** Counts shown in the backup header: live groups and live group expenses. */
export function countSnapshot(snapshot: BackupSnapshot): { groupCount: number; expenseCount: number } {
  const groups = snapshot.tables.groups ?? [];
  const tx = snapshot.tables.transactions ?? [];
  return {
    groupCount: groups.filter((g) => g.deleted_at == null).length,
    expenseCount: tx.filter((t) => t.deleted_at == null && t.group_id != null && t.type === "expense").length,
  };
}
