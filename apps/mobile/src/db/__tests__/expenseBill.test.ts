import { eq, sql } from "drizzle-orm";

import { GroupError } from "../../lib/group/types";
import { splitByItem } from "../../lib/split";
import {
  createBackupRepository,
  createGroupExpenseRepository,
  createGroupRepository,
  type ExpenseBillInput,
} from "../repositories";
import { expenseBillItems, expenseShares } from "../schema";
import type { AnyDb } from "../seed";
import { openTestDb } from "../testing/testDb";

/** The 345.000đ bill of the money-logic skill: 4 items plus 15.000đ service. */
async function setup() {
  const { db, sqlite } = openTestDb();
  const d = db as unknown as AnyDb;
  const groups = createGroupRepository(d);
  const exp = createGroupExpenseRepository(d);
  const g = await groups.createGroup({ name: "Đà Lạt", members: ["An", "Bình", "Chi"] });
  const [me, an, binh, chi] = g.members.map((m) => m.id);
  const bill: ExpenseBillInput = {
    items: [
      { name: " Lẩu bò ", amount: 120000, memberIds: [me, an] },
      { name: "Gà nướng", amount: 90000, memberIds: [binh, chi] },
      { name: "Cơm", amount: 60000, memberIds: [me, an, binh, chi] },
      { name: "Nước", amount: 60000, memberIds: [me, an, binh, chi] },
    ],
    serviceFee: 15000,
  };
  const sharesFor = (b: ExpenseBillInput, total: number) => {
    const r = splitByItem({
      items: b.items.map((it, i) => ({ id: String(i), ...it })),
      serviceFee: b.serviceFee,
      tax: b.tax,
      discount: b.discount,
      total,
      memberOrder: [me, an, binh, chi],
    });
    if (!r.ok) throw new Error(r.reason);
    return r.shares;
  };
  const input = {
    groupId: g.id,
    amount: 345000,
    payerMemberId: me,
    splitMode: "amount" as const,
    shares: sharesFor(bill, 345000),
    occurredAt: "2026-12-20T12:00:00Z",
    note: "Quán lẩu",
    source: "bill" as const,
    bill,
  };
  const allItems = (id: string) => db.select().from(expenseBillItems).where(eq(expenseBillItems.expense_id, id));
  const amounts = async (id: string) => (await exp.getShares(id)).map((s) => s.amount);
  return { db, d, sqlite, groups, exp, g, me, an, binh, chi, bill, input, sharesFor, allItems, amounts };
}

async function failure(p: Promise<unknown>): Promise<Pick<GroupError, "code" | "reason" | "diff">> {
  try {
    await p;
  } catch (e) {
    const { code, reason, diff } = e as GroupError;
    return { code, reason, diff };
  }
  throw new Error("expected a rejection");
}

describe("expense split by item: storage (#574)", () => {
  it("AC1: stores 4 item rows and the shares as a split by amount", async () => {
    const s = await setup();
    const row = await s.exp.createGroupExpense(s.input);
    expect(row).toMatchObject({ split_mode: "amount", amount: 345000, service_fee: 15000, tax: 0, discount: 0 });
    const items = await s.allItems(row.id);
    expect(items).toHaveLength(4);
    for (const it of items) {
      expect(it.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4/);
      expect(it).toMatchObject({ deleted_at: null, owner_id: null, created_at: row.created_at });
    }
    expect(await s.amounts(row.id)).toEqual([94091, 94091, 78409, 78409]);
  });

  it("AC2: loads the items in saved order with members, fee, tax and discount", async () => {
    const s = await setup();
    const bill = { ...s.bill, serviceFee: 20000, tax: 10000, discount: 15000 };
    const row = await s.exp.createGroupExpense({ ...s.input, bill, shares: s.sharesFor(bill, 345000) });
    const loaded = await s.exp.getBill(row.id);
    expect(loaded).toMatchObject({ serviceFee: 20000, tax: 10000, discount: 15000 });
    expect(loaded!.items.map((i) => [i.name, i.amount, i.memberIds])).toEqual([
      ["Lẩu bò", 120000, [s.me, s.an]],
      ["Gà nướng", 90000, [s.binh, s.chi]],
      ["Cơm", 60000, [s.me, s.an, s.binh, s.chi]],
      ["Nước", 60000, [s.me, s.an, s.binh, s.chi]],
    ]);
    const plain = await s.exp.createGroupExpense({ ...s.input, bill: undefined });
    expect(plain).toMatchObject({ service_fee: null, tax: null, discount: null });
    expect(await s.exp.getBill(plain.id)).toBeNull();
    const plan = s.sqlite
      .prepare("explain query plan select * from expense_bill_items where expense_id = ? and deleted_at is null")
      .all(row.id) as { detail: string }[];
    expect(plan.map((p) => p.detail).join(" ")).toMatch(/expense_bill_items_expense_id_deleted_at_idx/);
  });

  it("AC3: editing replaces the items, extras and shares", async () => {
    const s = await setup();
    const row = await s.exp.createGroupExpense(s.input);
    const bill = { items: [{ name: "Lẩu", amount: 200000, memberIds: [s.me, s.binh] }], discount: 20000 };
    const updated = await s.exp.updateGroupExpense(row.id, {
      amount: 180000,
      shares: s.sharesFor(bill, 180000).filter((x) => x.amount > 0),
      bill,
    });
    expect(updated).toMatchObject({ amount: 180000, service_fee: 0, tax: 0, discount: 20000 });
    expect((await s.exp.getBill(row.id))!.items.map((i) => i.name)).toEqual(["Lẩu"]);
    expect((await s.allItems(row.id)).filter((i) => i.deleted_at === null)).toHaveLength(1);
    expect(await s.amounts(row.id)).toEqual([90000, 90000]);
  });

  it("AC3: when a write fails in the middle of an edit nothing changes", async () => {
    const s = await setup();
    const row = await s.exp.createGroupExpense(s.input);
    const before = { bill: await s.exp.getBill(row.id), shares: await s.exp.getShares(row.id) };
    s.sqlite.exec(
      "create trigger boom before insert on expense_bill_items when new.name = 'Hỏng' begin select raise(abort, 'disk'); end",
    );
    const bill = {
      items: [
        { name: "Tốt", amount: 100000, memberIds: [s.me] },
        { name: "Hỏng", amount: 100000, memberIds: [s.an] },
      ],
    };
    await expect(
      s.exp.updateGroupExpense(row.id, {
        amount: 200000,
        note: "Khác",
        shares: [
          { memberId: s.me, amount: 100000 },
          { memberId: s.an, amount: 100000 },
        ],
        bill,
      }),
    ).rejects.toThrow();
    expect(await s.exp.getBill(row.id)).toEqual(before.bill);
    expect(await s.exp.getShares(row.id)).toEqual(before.shares);
    const [after] = await s.exp.listGroupExpenses(s.g.id);
    expect(after).toMatchObject({ amount: 345000, note: "Quán lẩu", updated_at: row.updated_at });
    // The same failure while creating leaves no expense behind.
    await expect(
      s.exp.createGroupExpense({
        ...s.input,
        amount: 200000,
        shares: [
          { memberId: s.me, amount: 100000 },
          { memberId: s.an, amount: 100000 },
        ],
        bill,
      }),
    ).rejects.toThrow();
    expect(await s.exp.listGroupExpenses(s.g.id)).toHaveLength(1);
  });

  it("keeps the items when an edit leaves the split alone, and drops them when the split changes", async () => {
    const s = await setup();
    const row = await s.exp.createGroupExpense(s.input);
    const before = await s.exp.getBill(row.id);
    await s.exp.updateGroupExpense(row.id, { note: "Lẩu tối" });
    await s.exp.updateGroupExpense(row.id, { amount: 345000, splitMode: "amount", shares: s.input.shares });
    expect(await s.exp.getBill(row.id)).toEqual(before);

    await s.exp.updateGroupExpense(row.id, {
      splitMode: "equal",
      shares: [s.me, s.an].map((memberId) => ({ memberId })),
    });
    expect(await s.exp.getBill(row.id)).toBeNull();
    const [after] = await s.exp.listGroupExpenses(s.g.id);
    expect(after).toMatchObject({ service_fee: null, tax: null, discount: null });
  });

  it("removes the items with bill: null", async () => {
    const s = await setup();
    const row = await s.exp.createGroupExpense(s.input);
    await s.exp.updateGroupExpense(row.id, { bill: null });
    expect(await s.exp.getBill(row.id)).toBeNull();
    expect(await s.amounts(row.id)).toEqual([94091, 94091, 78409, 78409]);
  });

  it("AC4: deleting soft-deletes the items; undo brings back only the current ones", async () => {
    const s = await setup();
    const row = await s.exp.createGroupExpense(s.input);
    const edited = { ...s.bill, items: s.bill.items.map((i) => ({ ...i, name: `${i.name.trim()} 2` })) };
    await s.exp.updateGroupExpense(row.id, { bill: edited });
    const before = await s.exp.getBill(row.id);
    await s.exp.softDeleteExpense(row.id);
    expect((await s.allItems(row.id)).every((i) => i.deleted_at !== null)).toBe(true);
    expect(await s.exp.getBill(row.id)).toBeNull();
    await s.exp.restoreExpense(row.id);
    expect(await s.exp.getBill(row.id)).toEqual(before);
    expect((await s.allItems(row.id)).filter((i) => i.deleted_at === null)).toHaveLength(4);
  });

  it("AC4: deleting the group soft-deletes the items", async () => {
    const s = await setup();
    const row = await s.exp.createGroupExpense(s.input);
    await s.groups.deleteGroup(s.g.id);
    expect((await s.allItems(row.id)).every((i) => i.deleted_at !== null)).toBe(true);
  });

  it("AC4: a backup carries the items and extras, and an older backup without the table still restores", async () => {
    const s = await setup();
    const row = await s.exp.createGroupExpense(s.input);
    const snap = JSON.parse(JSON.stringify(await createBackupRepository(s.d).exportSnapshot()));
    expect(snap.tables.expense_bill_items).toHaveLength(4);

    const fresh = openTestDb().db as unknown as AnyDb;
    await createBackupRepository(fresh).restoreSnapshot(snap);
    expect(await createGroupExpenseRepository(fresh).getBill(row.id)).toEqual(await s.exp.getBill(row.id));

    delete snap.tables.expense_bill_items;
    for (const t of snap.tables.transactions) {
      delete t.service_fee;
      delete t.tax;
      delete t.discount;
    }
    const old = openTestDb().db as unknown as AnyDb;
    await createBackupRepository(old).restoreSnapshot(snap);
    const restored = createGroupExpenseRepository(old);
    expect(await restored.getBill(row.id)).toBeNull();
    // By member: a restore does not keep the insertion order that member lists are sorted by.
    const byMember = async (repo: typeof restored) =>
      Object.fromEntries((await repo.getShares(row.id)).map((x) => [x.member_id, x.amount]));
    expect(await byMember(restored)).toEqual(await byMember(s.exp));
  });

  it("rejects a bill that does not describe the expense and writes nothing", async () => {
    const s = await setup();
    const withItems = (items: ExpenseBillInput["items"]) =>
      failure(s.exp.createGroupExpense({ ...s.input, bill: { ...s.bill, items } }));
    const [first, ...rest] = s.bill.items;
    expect(await withItems([{ ...first, amount: 110000 }, ...rest])).toEqual({
      code: "invalid_split",
      reason: "bill_total_mismatch",
      diff: -10000,
    });
    expect((await withItems([{ ...first, memberIds: [] }, ...rest])).reason).toBe("item_without_people");
    expect((await withItems([{ ...first, memberIds: [s.me, s.me] }, ...rest])).reason).toBe("duplicate_member");
    expect((await withItems([{ ...first, memberIds: ["x"] }, ...rest])).code).toBe("invalid_share_member");
    expect((await withItems([{ ...first, amount: 120000.5 }, ...rest])).reason).toBe("invalid_bill_amount");
    expect((await withItems([])).reason).toBe("no_items");
    const equal = failure(
      s.exp.createGroupExpense({ ...s.input, splitMode: "equal", shares: [{ memberId: s.me }], bill: s.bill }),
    );
    expect((await equal).reason).toBe("bill_needs_amount_split");
    const [{ n }] = await s.db.select({ n: sql<number>`count(*)` }).from(expenseShares);
    expect(n).toBe(0);
  });
});
