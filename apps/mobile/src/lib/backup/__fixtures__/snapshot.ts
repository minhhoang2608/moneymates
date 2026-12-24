import type { BackupSnapshot } from "../snapshot";

const ts = "2026-01-01T00:00:00.000Z";
const base = (id: string) => ({ id, created_at: ts, updated_at: ts, deleted_at: null, owner_id: null });

export function makeSnapshot(expenses = 10): BackupSnapshot {
  const tx = (i: number, extra: Record<string, unknown>) => ({
    ...base(`tx-${i}`),
    type: "expense",
    amount: 50_000 + i,
    currency: "VND",
    category_id: "cat-1",
    note: `Ăn trưa ${i}`,
    occurred_at: ts,
    group_id: null,
    ...extra,
  });
  const group = Array.from({ length: expenses }, (_, i) => tx(i, { group_id: i % 2 ? "g-1" : "g-2" }));
  return {
    schemaVersion: "0012_category_spelling",
    tables: {
      app_setting: [{ ...base("s-1"), key: "theme", value: "dark" }],
      category: [{ ...base("cat-1"), name: "Ăn uống" }],
      profile: [{ ...base("p-1"), display_name: "Tôi" }],
      bank_account: [{ ...base("b-1"), bin: "970436", account_number: "0123456789" }],
      groups: [
        { ...base("g-1"), name: "Đà Lạt", currency: "VND" },
        { ...base("g-2"), name: "Nhà trọ", currency: "VND" },
        { ...base("g-3"), name: "Cũ", currency: "VND", deleted_at: ts },
      ],
      group_members: [],
      transactions: [
        ...group,
        tx(100, {}),
        tx(101, {}),
        tx(102, { type: "income" }),
        tx(103, { group_id: "g-1", deleted_at: ts }),
      ],
      expense_shares: [],
      settlement_payments: [],
      payment_app_prefs: [],
      money_sources: [],
      hand_offs: [],
    },
  };
}
