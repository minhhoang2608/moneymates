import { and, eq, gte, isNull, lt } from "drizzle-orm";

import { monthBounds } from "@/lib/history/filter";
import { loadOverview } from "@/lib/stats/loadOverview";
import { toTransactionFilter, defaultFilters } from "@/lib/history/filter";
import { catId } from "@/testing/repoTestUtils";

import { PERF_TARGET_MS } from "@/lib/perf/targets";

import { newId } from "../ids";
import {
  createCategoryRepository,
  createGroupExpenseRepository,
  createGroupRepository,
  createTransactionRepository,
} from "../repositories";
import { expenseShares, groupMembers, groups, transactions } from "../schema";
import type { AnyDb } from "../seed";
import { openTestDb } from "../testing/testDb";

const NOW = new Date("2026-11-22T05:00:00Z");
const food = catId("Ăn uống", "expense");

function seed() {
  const { sqlite, db } = openTestDb();
  const a = db as unknown as AnyDb;
  const now = "2026-11-01T00:00:00.000Z";
  const insertGroup = sqlite.prepare("insert into groups (id, created_at, updated_at, name) values (?,?,?,?)");
  const insertMember = sqlite.prepare(
    "insert into group_members (id, created_at, updated_at, group_id, name, is_me) values (?,?,?,?,?,?)",
  );
  const insertTxn = sqlite.prepare(
    "insert into transactions (id, created_at, updated_at, type, amount, currency, category_id, note, occurred_at, money_source, source, group_id) values (?,?,?,?,?,?,?,?,?,?,?,?)",
  );
  const insertShare = sqlite.prepare(
    "insert into expense_shares (id, created_at, updated_at, transaction_id, member_id, amount) values (?,?,?,?,?,?)",
  );
  sqlite.transaction(() => {
    for (let g = 0; g < 30; g++) {
      const gid = newId();
      insertGroup.run(gid, now, now, `Nhóm ${g}`);
      const members = [0, 1, 2, 3].map((i) => {
        const id = newId();
        insertMember.run(id, now, now, gid, `M${i}`, i === 0 ? 1 : 0);
        return id;
      });
      for (let e = 0; e < 5000 / 30; e++) {
        const id = newId();
        const day = String((e % 28) + 1).padStart(2, "0");
        insertTxn.run(
          id,
          now,
          now,
          "expense",
          400_000,
          "VND",
          food,
          "",
          `2026-11-${day}T03:00:00.000Z`,
          "Tiền mặt",
          "manual",
          gid,
        );
        for (const m of members) insertShare.run(newId(), now, now, id, m, 100_000);
      }
    }
    for (let p = 0; p < 200; p++) {
      insertTxn.run(
        newId(),
        now,
        now,
        "expense",
        50_000,
        "VND",
        food,
        "",
        "2026-11-05T03:00:00.000Z",
        "Tiền mặt",
        "manual",
        null,
      );
    }
  })();
  return { sqlite, a };
}

const planOf = (sqlite: import("better-sqlite3").Database, q: { sql: string; params: unknown[] }) =>
  (sqlite.prepare(`explain query plan ${q.sql}`).all(...(q.params as never[])) as { detail: string }[]).map(
    (r) => r.detail,
  );

describe("group-only queries at 5.000 expenses (#524 AC4)", () => {
  it("never scan the whole transactions table", () => {
    const { sqlite, a } = seed();
    const { from, to } = monthBounds("2026-11");
    const shares = (a as any)
      .select({ amount: expenseShares.amount })
      .from(expenseShares)
      .innerJoin(transactions, eq(transactions.id, expenseShares.transaction_id))
      .innerJoin(groupMembers, eq(groupMembers.id, expenseShares.member_id))
      .innerJoin(groups, eq(groups.id, transactions.group_id))
      .where(
        and(
          isNull(expenseShares.deleted_at),
          isNull(transactions.deleted_at),
          isNull(groups.deleted_at),
          eq(groupMembers.is_me, true),
          eq(transactions.type, "expense"),
          gte(transactions.occurred_at, from),
          lt(transactions.occurred_at, to),
        ),
      )
      .toSQL();
    const lines = planOf(sqlite, shares);
    expect(lines.length).toBeGreaterThan(0);
    for (const l of lines) expect(l).not.toMatch(/^SCAN transactions\b/);

    const hist = sqlite
      .prepare(
        "select * from transactions where deleted_at is null and occurred_at >= ? and occurred_at < ? and category_id = ? and group_id is not null and type = 'expense' order by occurred_at desc",
      )
      .all(from, to, food);
    expect(hist.length).toBeGreaterThan(0);
    const histPlan = (
      sqlite
        .prepare(
          "explain query plan select * from transactions where deleted_at is null and occurred_at >= ? and occurred_at < ? and category_id = ? and group_id is not null and type = 'expense' order by occurred_at desc",
        )
        .all(from, to, food) as { detail: string }[]
    ).map((r) => r.detail);
    for (const l of histPlan) expect(l).not.toMatch(/^SCAN transactions\b/);
  });

  it("overview plus filtered history load fast and return only group rows", async () => {
    const { a } = seed();
    const repos = {
      transactions: createTransactionRepository(a),
      groupExpenses: createGroupExpenseRepository(a),
      categories: createCategoryRepository(a),
    };
    const t0 = Date.now();
    const o = await loadOverview(repos, { now: NOW });
    const rows = await repos.transactions.listWithReceiptFlag({
      ...toTransactionFilter(defaultFilters(NOW)),
      categoryId: food,
    });
    expect(Date.now() - t0).toBeLessThan(1500);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => r.group_id !== null && r.my_share === 100_000)).toBe(true);
    expect(o.overview.expenseTotal).toBe(rows.length * 100_000);
  });

  it("AC6: listGroups returns the currency and stays within the tap target", async () => {
    const { a } = seed();
    const repo = createGroupRepository(a);
    const t0 = Date.now();
    const list = await repo.listGroups();
    const hasExpenses = await repo.groupHasExpenses(list[0].id);
    expect(Date.now() - t0).toBeLessThan(PERF_TARGET_MS.tapResponse);
    expect(list).toHaveLength(30);
    expect(list.every((g) => g.currency === "VND")).toBe(true);
    expect(hasExpenses).toBe(true);
  });
});
