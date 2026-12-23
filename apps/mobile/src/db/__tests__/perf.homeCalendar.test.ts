import { newId } from "../ids";
import { createGroupExpenseRepository } from "../repositories";
import type { AnyDb } from "../seed";
import { openTestDb } from "../testing/testDb";
import { catId } from "@/testing/repoTestUtils";
import { monthBounds } from "@/lib/history/filter";

const food = catId("Ăn uống", "expense");

describe("home calendar at 5.000 expenses (#541)", () => {
  it("avoids a full transactions scan and stays fast", async () => {
    const { sqlite, db } = openTestDb();
    const now = "2026-11-01T00:00:00.000Z";
    const g = sqlite.prepare("insert into groups (id, created_at, updated_at, name) values (?,?,?,?)");
    const m = sqlite.prepare(
      "insert into group_members (id, created_at, updated_at, group_id, name, is_me) values (?,?,?,?,?,?)",
    );
    const t = sqlite.prepare(
      "insert into transactions (id, created_at, updated_at, type, amount, currency, category_id, note, occurred_at, money_source, source, group_id) values (?,?,?,?,?,?,?,?,?,?,?,?)",
    );
    const sh = sqlite.prepare(
      "insert into expense_shares (id, created_at, updated_at, transaction_id, member_id, amount) values (?,?,?,?,?,?)",
    );
    sqlite.transaction(() => {
      for (let i = 0; i < 30; i++) {
        const gid = newId();
        g.run(gid, now, now, `N${i}`);
        const ms = [0, 1].map((k) => {
          const id = newId();
          m.run(id, now, now, gid, `M${k}`, k === 0 ? 1 : 0);
          return id;
        });
        for (let e = 0; e < 167; e++) {
          const id = newId();
          const day = String((e % 28) + 1).padStart(2, "0");
          t.run(
            id,
            now,
            now,
            "expense",
            200000,
            "VND",
            food,
            "",
            `2026-11-${day}T03:00:00.000Z`,
            "Tiền mặt",
            "manual",
            gid,
          );
          for (const mid of ms) sh.run(newId(), now, now, id, mid, 100000);
        }
      }
    })();
    const { from, to } = monthBounds("2026-11");
    const plan = (
      sqlite
        .prepare(
          "explain query plan select sum(s.amount) from expense_shares s join transactions t on t.id = s.transaction_id join group_members gm on gm.id = s.member_id where s.deleted_at is null and t.deleted_at is null and t.group_id is not null and gm.is_me = 1 and t.type = 'expense' and t.occurred_at >= ? and t.occurred_at < ?",
        )
        .all(from, to) as { detail: string }[]
    ).map((r) => r.detail);
    for (const l of plan) expect(l).not.toMatch(/^SCAN t\b|^SCAN transactions\b/);

    const exp = createGroupExpenseRepository(db as unknown as AnyDb);
    const t0 = Date.now();
    const days = await exp.getDayTotals(2026, 11);
    const sum = await exp.getMonthSummary(2026, 11);
    expect(Date.now() - t0).toBeLessThan(1000);
    expect(sum.total).toBe(5010 * 100000);
    expect(Object.keys(days).length).toBe(28);
  });
});
