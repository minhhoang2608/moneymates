import { catId } from "@/testing/repoTestUtils";

import { newId } from "../ids";
import { createGroupExpenseRepository, createGroupRepository } from "../repositories";
import type { AnyDb } from "../seed";
import { openTestDb } from "../testing/testDb";

const food = catId("Ăn uống", "expense");

describe("Thêm chi tiêu save at 5.000 expenses (#552 AC4)", () => {
  it("createGroupExpense stays under 200 ms with 5.000 expenses in the database", async () => {
    const { sqlite, db } = openTestDb();
    const a = db as unknown as AnyDb;
    const g = await createGroupRepository(a).createGroup({ name: "Đà Lạt", members: ["An", "Bình"] });
    const now = "2026-11-01T00:00:00.000Z";
    const insertTxn = sqlite.prepare(
      "insert into transactions (id, created_at, updated_at, type, amount, currency, category_id, note, occurred_at, money_source, source, group_id) values (?,?,?,?,?,?,?,?,?,?,?,?)",
    );
    const insertShare = sqlite.prepare(
      "insert into expense_shares (id, created_at, updated_at, transaction_id, member_id, amount) values (?,?,?,?,?,?)",
    );
    sqlite.transaction(() => {
      for (let i = 0; i < 5000; i++) {
        const id = newId();
        const day = String((i % 28) + 1).padStart(2, "0");
        insertTxn.run(
          id,
          now,
          now,
          "expense",
          300_000,
          "VND",
          food,
          "",
          `2026-11-${day}T03:00:00.000Z`,
          "",
          "manual",
          g.id,
        );
        for (const m of g.members) insertShare.run(newId(), now, now, id, m.id, 100_000);
      }
    })();

    const repo = createGroupExpenseRepository(a);
    const t0 = performance.now();
    await repo.createGroupExpense({
      groupId: g.id,
      amount: 1_000_000,
      payerMemberId: g.members[0].id,
      splitMode: "equal",
      shares: g.members.map((m) => ({ memberId: m.id })),
      occurredAt: "2026-11-22T03:00:00.000Z",
      categoryId: food,
      note: "Ăn tối",
      source: "manual",
    });
    expect(performance.now() - t0).toBeLessThan(200);
  });
});
