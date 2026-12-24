import { isNull } from "drizzle-orm";

import { buildPerfDataset } from "../perf/perfDataset";
import { seedPerfData } from "../perf/seedPerfData";
import { createGroupExpenseRepository, createGroupRepository, createSettlementRepository } from "../repositories";
import { groups } from "../schema";
import type { AnyDb } from "../seed";
import { openTestDb } from "../testing/testDb";

describe("listOpenBalances (#688)", () => {
  it("AC1, AC6: one query gives the balances of every group summary on the 5.000-expense seed", async () => {
    const { sqlite, db } = openTestDb();
    const d = db as unknown as AnyDb;
    await seedPerfData(d, buildPerfDataset());
    const st = createSettlementRepository(d);

    const prepare = jest.spyOn(sqlite, "prepare");
    const open = await st.listOpenBalances();
    expect(prepare).toHaveBeenCalledTimes(1);
    prepare.mockRestore();

    const expected: Record<string, number> = {};
    for (const g of await d.select({ id: groups.id }).from(groups).where(isNull(groups.deleted_at))) {
      for (const r of (await st.getGroupSummary(g.id)).rows) {
        if (!r.isMe && r.balance !== 0) expected[r.memberId] = r.balance;
      }
    }
    expect(Object.keys(expected).length).toBeGreaterThan(0);
    expect(Object.fromEntries(open.map((b) => [b.memberId, b.balance]))).toEqual(expected);
    expect(open.filter((b) => b.balance < 0).reduce((s, b) => s - b.balance, 0)).toBe(await st.totalReceivable());
  });

  it("follows partial payments and undo, and leaves out settled members and deleted groups", async () => {
    const d = openTestDb().db as unknown as AnyDb;
    const st = createSettlementRepository(d);
    const groupsRepo = createGroupRepository(d);
    const g = await groupsRepo.createGroup({ name: "Đà Lạt", members: ["An", "Bình"] });
    const [me, an, binh] = g.members.map((m) => m.id);
    const add = (amount: number, payerMemberId: string, members: string[]) =>
      createGroupExpenseRepository(d).createGroupExpense({
        groupId: g.id,
        amount,
        payerMemberId,
        splitMode: "equal",
        shares: members.map((memberId) => ({ memberId })),
        occurredAt: "2026-12-05T03:00:00Z",
      });
    await add(200_000, me, [me, an]); // An owes me 100.000
    await add(60_000, binh, [me, binh]); // I owe Bình 30.000
    const row = (memberId: string, name: string, balance: number) => ({
      groupId: g.id,
      memberId,
      name,
      balance,
      currency: "VND",
      originalBalance: balance,
      converted: true,
    });
    expect(await st.listOpenBalances()).toEqual([row(an, "An", -100_000), row(binh, "Bình", 30_000)]);

    const part = await st.markPaid(g.id, an, 40_000);
    await st.markPaid(g.id, binh, 30_000);
    expect(await st.listOpenBalances()).toEqual([row(an, "An", -60_000)]);
    await st.undoPayment(part.id);
    expect(await st.listOpenBalances()).toEqual([row(an, "An", -100_000)]);

    await groupsRepo.deleteGroup(g.id);
    expect(await st.listOpenBalances()).toEqual([]);
  });
});
