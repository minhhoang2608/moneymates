import { PERF_DATA_SIZE } from "@/lib/perf/targets";
import { monthKeyOf } from "@/lib/stats/monthKey";

import { createGroupExpenseRepository, createGroupRepository, createSettlementRepository } from "../../repositories";
import type { AnyDb } from "../../seed";
import { openTestDb } from "../../testing/testDb";
import { buildPerfDataset, PERF_END_MONTH } from "../perfDataset";
import { seedPerfData } from "../seedPerfData";

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const TABLES = ["groups", "group_members", "transactions", "expense_shares", "settlement_payments"];

async function seeded(data = buildPerfDataset()) {
  const { sqlite, db } = openTestDb();
  await seedPerfData(db as unknown as AnyDb, data);
  const dump = () => TABLES.map((t) => sqlite.prepare(`select * from ${t} order by rowid`).all());
  return { sqlite, db: db as unknown as AnyDb, dump };
}

describe("performance data set (#580 AC1)", () => {
  const data = buildPerfDataset();

  it("two runs write identical rows", async () => {
    const [first, second] = [await seeded(), await seeded()];
    expect(second.dump()).toEqual(first.dump());
  });

  it("has 5.000 expenses, 30 groups and 300 members with one Tôi per group", () => {
    expect(data.transactions).toHaveLength(5000);
    expect(data.groups).toHaveLength(30);
    expect(data.members).toHaveLength(300);
    expect(data.members.filter((m) => m.is_me)).toHaveLength(30);
    expect(PERF_DATA_SIZE).toEqual({ expenses: 5000, groups: 30, membersPerGroup: 10, months: 24 });
  });

  it("spans exactly 24 Vietnam-local months, every group in every month", () => {
    const months = new Set(data.transactions.map((t) => monthKeyOf(t.occurred_at)));
    expect(months.size).toBe(24);
    expect([...months].sort()[0]).toBe("2025-01");
    expect([...months].sort()[23]).toBe(PERF_END_MONTH);
    expect(new Set(data.transactions.map((t) => `${t.group_id} ${monthKeyOf(t.occurred_at)}`)).size).toBe(30 * 24);
  });

  it("moves with endMonth but keeps ids and amounts", () => {
    const other = buildPerfDataset({ endMonth: "2027-02" });
    expect(other.transactions.map((t) => [t.id, t.amount])).toEqual(data.transactions.map((t) => [t.id, t.amount]));
    expect(monthKeyOf(other.transactions[23 * 30].occurred_at)).toBe("2027-02");
  });

  it("uses unique UUID v4 ids and integer VND, and shares add up to each expense", () => {
    const rows = [data.groups, data.members, data.transactions, data.shares, data.settlements].flat();
    expect(rows.every((r) => UUID_V4.test(r.id!))).toBe(true);
    expect(new Set(rows.map((r) => r.id)).size).toBe(rows.length);
    const sums = new Map<string, number>();
    for (const s of data.shares) sums.set(s.transaction_id, (sums.get(s.transaction_id) ?? 0) + s.amount);
    expect(data.transactions.every((t) => Number.isSafeInteger(t.amount) && sums.get(t.id!) === t.amount)).toBe(true);
    expect(new Set(data.transactions.map((t) => t.split_mode))).toEqual(new Set(["equal", "amount", "percent"]));
  });
});

describe("seedPerfData", () => {
  it("does nothing on an already seeded database", async () => {
    const { db, dump } = await seeded();
    const before = dump();
    await expect(seedPerfData(db)).resolves.toBe(false);
    expect(dump()).toEqual(before);
  });

  it("gives a settlement list with full, partial and open items the repositories can read", async () => {
    const { db } = await seeded();
    const [group] = await createGroupRepository(db).listGroups();
    expect(group.name).toBe("Hà Nội 30"); // newest first: the card the Maestro flow looks for
    const { items } = await createSettlementRepository(db).getGroupSummary(group.id);
    expect(items.some((i) => i.fullyPaid)).toBe(true);
    expect(items.some((i) => !i.fullyPaid && i.paidAmount > 0)).toBe(true);
    expect(items.some((i) => i.paidAmount === 0)).toBe(true);
  });

  it("filters a group's expenses and sums payer chips quickly (#710 AC2, < 300 ms)", async () => {
    const { db } = await seeded();
    const groups = await createGroupRepository(db).listGroups();
    const exp = createGroupExpenseRepository(db);
    const group = groups.reduce((a, b) => (b.total > a.total ? b : a));
    const payer = (await exp.spentInGroupBy(group.id, "payer"))[0].key;
    const started = performance.now();
    const [page] = await Promise.all([
      exp.listGroupExpenses(group.id, { offset: 0, limit: 30 }, { payerMemberId: payer, search: "a" }),
      exp.spentInGroup(group.id),
      exp.spentInGroupBy(group.id, "payer"),
    ]);
    expect(performance.now() - started).toBeLessThan(300);
    expect(page.every((r) => r.paid_by_member_id === payer)).toBe(true);
  });
});
