import { and, eq, isNull } from "drizzle-orm";

import { buildPerfDataset } from "../perf/perfDataset";
import { seedPerfData } from "../perf/seedPerfData";
import {
  createGroupExpenseRepository,
  createGroupRepository,
  createProfileRepository,
  createSettlementRepository,
} from "../repositories";
import { expenseShares, groupMembers, groups, transactions } from "../schema";
import type { AnyDb } from "../seed";
import { openTestDb } from "../testing/testDb";

/** The pre-#639 algorithm: one full group summary per live group. */
async function legacyTotalReceivable(d: AnyDb): Promise<number> {
  const st = createSettlementRepository(d);
  const gs = await d.select({ id: groups.id }).from(groups).where(isNull(groups.deleted_at));
  let total = 0;
  for (const g of gs) {
    const { rows, items } = await st.getGroupSummary(g.id);
    const meId = rows.find((r) => r.isMe)?.memberId;
    for (const i of items) if (i.to === meId) total += i.remaining;
  }
  return total;
}

async function setup() {
  const d = openTestDb().db as unknown as AnyDb;
  await createProfileRepository(d).setDisplayName("Hoàng");
  const groupsRepo = createGroupRepository(d);
  const exp = createGroupExpenseRepository(d);
  const st = createSettlementRepository(d);
  const g = await groupsRepo.createGroup({ name: "Đà Lạt", members: ["An", "Bình"] });
  const [me, an, binh] = g.members.map((m) => m.id);
  const add = (amount: number, payer: string, members = [me, an, binh]) =>
    exp.createGroupExpense({
      groupId: g.id,
      amount,
      payerMemberId: payer,
      splitMode: "equal",
      shares: members.map((memberId) => ({ memberId })),
      occurredAt: "2026-12-05T03:00:00Z",
    });
  const both = async (expected: number) => {
    const fresh = await st.totalReceivable();
    expect(fresh).toBe(await legacyTotalReceivable(d));
    expect(fresh).toBe(expected);
  };
  return { d, groupsRepo, exp, st, g, me, an, binh, add, both };
}

describe("totalReceivable in one SQL query (#639)", () => {
  it("AC3: matches the old result on the perf seed with payments and soft-deleted rows", async () => {
    const d = openTestDb().db as unknown as AnyDb;
    await seedPerfData(d, buildPerfDataset());
    const st = createSettlementRepository(d);
    const exp = createGroupExpenseRepository(d);
    const gs = await d.select({ id: groups.id }).from(groups).where(isNull(groups.deleted_at));
    expect(gs.length).toBeGreaterThan(5);
    const before = await st.totalReceivable();
    expect(before).toBeGreaterThan(0);
    expect(before).toBe(await legacyTotalReceivable(d));

    // Partial payments on several members, one of them undone.
    let undone: string | null = null;
    for (const g of gs.slice(0, 6)) {
      const { items } = await st.getGroupSummary(g.id);
      for (const [i, item] of items
        .filter((x) => x.remaining > 1)
        .slice(0, 3)
        .entries()) {
        const p = await st.markPaid(g.id, item.memberId, Math.floor(item.remaining / (i + 2)));
        if (!undone) undone = p.id;
      }
    }
    if (undone) await st.undoPayment(undone);
    expect(await st.totalReceivable()).toBe(await legacyTotalReceivable(d));

    // Soft-deleted expense, soft-deleted share of a live expense, soft-deleted group.
    const live = await d
      .select({ id: transactions.id, group_id: transactions.group_id })
      .from(transactions)
      .where(and(eq(transactions.type, "expense"), isNull(transactions.deleted_at)))
      .limit(40);
    await exp.softDeleteExpense(live[0].id);
    await d
      .update(expenseShares)
      .set({ deleted_at: "2026-12-01T00:00:00Z" })
      .where(eq(expenseShares.transaction_id, live[1].id));
    await createGroupRepository(d).deleteGroup(gs[gs.length - 1].id);
    // A soft-deleted share unbalances its group in the old code (it throws); only compare when it computes.
    const legacy = await legacyTotalReceivable(d).catch(() => null);
    if (legacy !== null) expect(await st.totalReceivable()).toBe(legacy);
    expect(Number.isInteger(await st.totalReceivable())).toBe(true);
  });

  it("small fixtures", async () => {
    const s = await setup();
    await s.both(0); // group without debt
    await s.add(300000, s.me); // An and Bình each owe 100000
    await s.both(200000);
    await s.add(90000, s.an); // I owe An 30000, Bình owes An; owed to me by Bình only
    await s.both(170000);
  });

  it("I owe: pay_from_me adds nothing; partial and full payments lower the figure exactly", async () => {
    const s = await setup();
    await s.add(60000, s.an, [s.me, s.an]); // I owe An 30000
    await s.both(0);
    await s.add(200000, s.me, [s.me, s.binh]); // Bình owes me 100000
    await s.both(100000);
    const p = await s.st.markPaid(s.g.id, s.binh, 40000);
    await s.both(60000);
    await s.st.undoPayment(p.id);
    await s.both(100000);
    await s.st.markPaid(s.g.id, s.binh, 100000);
    await s.both(0);
  });

  it("a group without a me member counts 0, and no groups gives 0", async () => {
    const d = openTestDb().db as unknown as AnyDb;
    const st = createSettlementRepository(d);
    expect(await st.totalReceivable()).toBe(0);
    const s = await setup();
    await s.add(300000, s.me);
    await s.d.update(groupMembers).set({ is_me: false }).where(eq(groupMembers.id, s.me));
    expect(await s.st.totalReceivable()).toBe(0);
  });

  it("AC4: stays fresh after add, edit, delete, restore, pay and undo", async () => {
    const s = await setup();
    const e = await s.add(300000, s.me); // 200000
    await s.both(200000);
    await s.exp.updateGroupExpense(e.id, { amount: 600000 });
    await s.both(400000);
    await s.exp.updateGroupExpense(e.id, {
      splitMode: "equal",
      shares: [{ memberId: s.me }, { memberId: s.an }],
    });
    await s.both(300000);
    await s.exp.softDeleteExpense(e.id);
    await s.both(0);
    await s.exp.restoreExpense(e.id);
    await s.both(300000);
    const p = await s.st.markPaid(s.g.id, s.an, 100000);
    await s.both(200000);
    expect((await s.exp.getMonthSummary(2026, 12)).receivable).toBe(200000);
    await s.st.undoPayment(p.id);
    await s.both(300000);
    expect((await s.exp.getMonthSummary(2026, 12)).receivable).toBe(300000);
  });
});
