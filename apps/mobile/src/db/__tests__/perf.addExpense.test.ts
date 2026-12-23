import { catId } from "@/testing/repoTestUtils";

import { createGroupExpenseRepository, createGroupRepository } from "../repositories";
import type { AnyDb } from "../seed";
import { seedGroupExpenses } from "../testing/seedExpenses";
import { openTestDb } from "../testing/testDb";

const food = catId("Ăn uống", "expense");

describe("Thêm chi tiêu save at 5.000 expenses (#552 AC4)", () => {
  it("createGroupExpense stays under 200 ms with 5.000 expenses in the database", async () => {
    const { sqlite, db } = openTestDb();
    const a = db as unknown as AnyDb;
    const g = await createGroupRepository(a).createGroup({ name: "Đà Lạt", members: ["An", "Bình"] });
    seedGroupExpenses(sqlite, { groupId: g.id, memberIds: g.members.map((m) => m.id), categoryId: food, count: 5000 });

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
