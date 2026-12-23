import { render } from "@testing-library/react-native";
import type { ReactElement } from "react";

import { RepositoriesProvider } from "@/db/RepositoriesProvider";
import {
  createCategoryRepository,
  createGroupRepository,
  createMoneySourceRepository,
  createTransactionRepository,
} from "@/db/repositories";
import { category, moneySources, transactions } from "@/db/schema";
import { openTestDb } from "@/db/testing/testDb";
import { DEFAULT_CATEGORIES } from "@/lib/category/defaults";

export const catId = (name: string, type: "expense" | "income" = "expense") =>
  DEFAULT_CATEGORIES.find((c) => c.name === name && c.type === type)!.id;

/** In-memory db plus a mount helper that wraps the UI in the repositories provider. */
export function setup(ui: () => ReactElement) {
  const { db } = openTestDb();
  const repos = { transactions: createTransactionRepository(db) };
  const mount = async (el: ReactElement = ui()) =>
    await render(<RepositoriesProvider db={db}>{el}</RepositoriesProvider>);
  return { db, repos, mount };
}

type SeedDb = Parameters<typeof createTransactionRepository>[0];

/**
 * v1.1 hides personal expenses, income and money sources but never deletes them. This seeds one of each
 * (plus a custom income category) so screen tests can prove nothing crashes and nothing is removed.
 */
export async function seedHiddenRows(db: SeedDb) {
  const incomeCategory = await createCategoryRepository(db).create({
    name: "Thưởng",
    kind: "income",
    icon: "T",
    color: "#2E7D32",
  });
  const source = await createMoneySourceRepository(db).addSource("Visa", "card");
  const repo = createTransactionRepository(db);
  const personal = await repo.create({
    type: "expense",
    amount: 70_000,
    category_id: catId("Ăn uống"),
    occurred_at: "2025-11-05T03:00:00Z",
    money_source: "Visa",
  });
  const income = await repo.create({
    type: "income",
    amount: 25_000_000,
    category_id: incomeCategory.id,
    occurred_at: "2025-11-01T03:00:00Z",
    money_source: "Visa",
  });
  return { incomeCategory, source, personal, income };
}

/** Counts live rows (deleted_at null) of the three tables the hidden data lives in. */
export async function countLiveRows(db: SeedDb) {
  const live = (rows: { deleted_at: string | null }[]) => rows.filter((r) => r.deleted_at === null).length;
  const [t, c, s] = await Promise.all([
    db.select().from(transactions),
    db.select().from(category),
    db.select().from(moneySources),
  ]);
  return { transactions: live(t), categories: live(c), moneySources: live(s) };
}

/** Creates one active group (members Tôi, An, Bình) so "Ghi vào" resolves to it by default. */
export async function seedGroup(db: SeedDb, name = "Nhóm test") {
  return createGroupRepository(db).createGroup({ name, members: ["An", "Bình"] });
}
