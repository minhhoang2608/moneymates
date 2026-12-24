import {
  createGroupExpenseRepository,
  createGroupRepository,
  createProfileRepository,
  createSettlementRepository,
} from "../repositories";
import { expenseShares, groups, transactions } from "../schema";
import type { AnyDb } from "../seed";
import { openTestDb } from "../testing/testDb";
import { eq } from "drizzle-orm";

async function setup() {
  const { db } = openTestDb();
  const d = db as unknown as AnyDb;
  await createProfileRepository(d).setDisplayName("Hoàng");
  const groupsRepo = createGroupRepository(d);
  const exp = createGroupExpenseRepository(d);
  const g = await groupsRepo.createGroup({ name: "Đà Lạt", members: ["An"] });
  const [me, an] = g.members.map((m) => m.id);
  const add = (amount: number, at: string, payer = me, groupId = g.id, members = [me, an]) =>
    exp.createGroupExpense({
      groupId,
      amount,
      payerMemberId: payer,
      splitMode: "equal",
      shares: members.map((memberId) => ({ memberId })),
      occurredAt: at,
    });
  return { d, db, groupsRepo, exp, g, me, an, add };
}

describe("home calendar queries (#541)", () => {
  it("AC1: day totals and month total, with the +7h day boundary", async () => {
    const s = await setup();
    await s.add(240000, "2026-12-05T03:00:00Z");
    await s.add(2400000, "2026-12-06T16:30:00Z"); // 23:30 VN on the 6th
    await s.add(100000, "2026-12-06T17:30:00Z"); // 00:30 VN on the 7th
    expect(await s.exp.getDayTotals(2026, 12)).toEqual({ 5: 120000, 6: 1200000, 7: 50000 });
    const sum = await s.exp.getMonthSummary(2026, 12);
    expect(sum.total).toBe(1370000);
  });

  it("AC3: previous month and +30%, with year rollover", async () => {
    const s = await setup();
    await s.add(2000000, "2026-11-10T03:00:00Z");
    await s.add(2600000, "2026-12-10T03:00:00Z");
    const sum = await s.exp.getMonthSummary(2026, 12);
    expect(sum).toMatchObject({ total: 1300000, previousTotal: 1000000, changeBp: 3000, alert: "up" });
    await s.add(400000, "2027-01-03T03:00:00Z");
    expect(await s.exp.getMonthSummary(2027, 1)).toMatchObject({ total: 200000, previousTotal: 1300000 });
  });

  it("AC4: getExpensesForDay returns both expenses with my share", async () => {
    const s = await setup();
    await s.add(200000, "2026-12-05T03:00:00Z");
    await s.add(300000, "2026-12-05T05:00:00Z", s.an);
    await s.add(100000, "2026-12-06T03:00:00Z");
    const rows = await s.exp.getExpensesForDay("2026-12-05");
    expect(rows.map((r) => [r.amount, r.my_share])).toEqual([
      [300000, 150000],
      [200000, 100000],
    ]);
  });

  it("AC5: no groups -> zeros", async () => {
    const { db } = openTestDb();
    const exp = createGroupExpenseRepository(db as unknown as AnyDb);
    expect(await exp.getDayTotals(2026, 12)).toEqual({});
    expect(await exp.getMonthSummary(2026, 12)).toEqual({
      total: 0,
      previousTotal: 0,
      receivable: 0,
      changeBp: null,
      alert: "none",
      unconverted: [],
      payableUnconverted: [],
    });
    expect(await exp.getExpensesForDay("2026-12-05")).toEqual([]);
  });

  it("AC6: deleted rows are excluded and results are integers", async () => {
    const s = await setup();
    const keep = await s.add(200000, "2026-12-05T03:00:00Z");
    const gone = await s.add(400000, "2026-12-05T04:00:00Z");
    const now = "2026-12-06T00:00:00.000Z";
    await s.db.update(transactions).set({ deleted_at: now }).where(eq(transactions.id, gone.id));
    const other = await s.groupsRepo.createGroup({ name: "Xoá", members: ["B"] });
    await s.add(
      600000,
      "2026-12-05T03:00:00Z",
      other.members[0].id,
      other.id,
      other.members.map((m) => m.id),
    );
    await s.db.update(groups).set({ deleted_at: now }).where(eq(groups.id, other.id));
    await s.db.update(transactions).set({ group_id: null }).where(eq(transactions.id, "none"));
    const t = await s.exp.getDayTotals(2026, 12);
    expect(t).toEqual({ 5: 100000 });
    expect(Object.values(t).every(Number.isSafeInteger)).toBe(true);
    expect(keep.id).toBeTruthy();
    void expenseShares;
  });

  it("receivable: 4-person split I paid 1.000.000 -> 750.000", async () => {
    const s = await setup();
    const g4 = await s.groupsRepo.createGroup({ name: "Bốn", members: ["A", "B", "C"] });
    const ids = g4.members.map((m) => m.id);
    await s.add(1000000, "2026-12-05T03:00:00Z", ids[0], g4.id, ids);
    expect(await createSettlementRepository(s.d).totalReceivable()).toBe(750000);
    expect((await s.exp.getMonthSummary(2026, 12)).receivable).toBe(750000);
  });

  it("getYearMonthTotals sums my share per VN month and skips deleted rows", async () => {
    const s = await setup();
    await s.add(200000, "2026-01-05T03:00:00Z");
    await s.add(400000, "2026-12-31T17:30:00Z"); // 00:30 VN on 1 Jan 2027
    await s.add(600000, "2026-12-10T03:00:00Z");
    const gone = await s.add(800000, "2026-12-11T03:00:00Z");
    await s.db.update(transactions).set({ deleted_at: "2026-12-12T00:00:00.000Z" }).where(eq(transactions.id, gone.id));
    expect(await s.exp.getYearMonthTotals(2026)).toEqual({ 1: 100000, 12: 300000 });
    expect(await s.exp.getYearMonthTotals(2027)).toEqual({ 1: 200000 });
    expect(await s.exp.getYearMonthTotals(2025)).toEqual({});
  });
});
