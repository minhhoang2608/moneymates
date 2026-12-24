import { eq } from "drizzle-orm";

import { parseMoneyInput } from "../../lib/money";
import { createGroupExpenseRepository, createGroupRepository } from "../repositories";
import { transactions } from "../schema";
import type { AnyDb } from "../seed";
import { openTestDb } from "../testing/testDb";

async function setup(currency: string) {
  const { db } = openTestDb();
  const d = db as unknown as AnyDb;
  const exp = createGroupExpenseRepository(d);
  const g = await createGroupRepository(d).createGroup({ name: "New York", currency, members: ["An", "Bình"] });
  const ids = g.members.map((m) => m.id);
  return { db, d, exp, g, ids };
}
const when = "2026-11-20T08:00:00Z";

describe("group expenses in the group currency (#874)", () => {
  it("AC1 a USD expense typed as 12,50 is stored as 1250 USD", async () => {
    const { db, exp, g, ids } = await setup("USD");
    const parsed = parseMoneyInput("12,50", 2);
    if (!parsed.ok) throw new Error("parse");
    const t = await exp.createGroupExpense({
      groupId: g.id,
      amount: parsed.minor,
      payerMemberId: ids[0],
      splitMode: "equal",
      shares: ids.map((memberId) => ({ memberId })),
      occurredAt: when,
    });
    const row = (await db.select().from(transactions).where(eq(transactions.id, t.id)))[0];
    expect(row.amount).toBe(1250);
    expect(row.currency).toBe("USD");
  });

  it("AC3 10,00 USD split equally over 3 gives 3,34 / 3,33 / 3,33", async () => {
    const { exp, g, ids } = await setup("USD");
    const t = await exp.createGroupExpense({
      groupId: g.id,
      amount: 1000,
      payerMemberId: ids[0],
      splitMode: "equal",
      shares: ids.map((memberId) => ({ memberId })),
      occurredAt: when,
    });
    const shares = await exp.getShares(t.id);
    expect(shares.map((s) => s.amount)).toEqual([334, 333, 333]);
  });

  it("a VND group still stores VND, and an edit keeps the stored currency", async () => {
    const { db, exp, g, ids } = await setup("VND");
    const t = await exp.createGroupExpense({
      groupId: g.id,
      amount: 300_000,
      payerMemberId: ids[0],
      splitMode: "equal",
      shares: ids.map((memberId) => ({ memberId })),
      occurredAt: when,
    });
    await exp.updateGroupExpense(t.id, { amount: 600_000 });
    const row = (await db.select().from(transactions).where(eq(transactions.id, t.id)))[0];
    expect([row.amount, row.currency]).toEqual([600_000, "VND"]);
  });
});
