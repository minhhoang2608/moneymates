import { eq } from "drizzle-orm";

import { GroupError } from "../../lib/group/types";
import { formatSettlementItem } from "../../lib/settlement";
import {
  createGroupExpenseRepository,
  createGroupRepository,
  createProfileRepository,
  createSettlementRepository,
  createTransactionRepository,
} from "../repositories";
import { settlementPayments } from "../schema";
import type { AnyDb } from "../seed";
import { openTestDb } from "../testing/testDb";

async function setup() {
  const { db } = openTestDb();
  const d = db as unknown as AnyDb;
  const groups = createGroupRepository(d);
  const exp = createGroupExpenseRepository(d);
  const tx = createTransactionRepository(d);
  const st = createSettlementRepository(d);
  await createProfileRepository(d).setDisplayName("Hoàng");
  const g = await groups.createGroup({ name: "Đà Lạt", members: ["An", "Bình"] });
  const [me, an, binh] = g.members.map((m) => m.id);
  const names: Record<string, string> = { [me]: "Tôi", [an]: "An", [binh]: "Bình" };
  const spend = (amount: number, payer: string, who: string[] = [me, an, binh], at = "2026-11-20T08:00:00Z") =>
    exp.createGroupExpense({
      groupId: g.id,
      amount,
      payerMemberId: payer,
      splitMode: "equal",
      shares: who.map((memberId) => ({ memberId })),
      occurredAt: at,
    });
  const text = async () =>
    (await st.getGroupSummary(g.id)).items
      .filter((i) => !i.fullyPaid)
      .map((i) => formatSettlementItem(i, (id) => names[id]));
  const bal = async (id: string) => (await st.getGroupSummary(g.id)).rows.find((r) => r.memberId === id)!;
  return { db, d, groups, exp, tx, st, g, me, an, binh, spend, text, bal };
}
const code = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    return (e as GroupError).code;
  }
  return null;
};

describe("settlement repository", () => {
  it("AC1: summary rows and items", async () => {
    const s = await setup();
    await s.spend(900000, s.me);
    await s.spend(300000, s.binh);
    const { rows } = await s.st.getGroupSummary(s.g.id);
    expect(rows.map((r) => [r.isMe, r.paid, r.owed, r.balance])).toEqual([
      [true, 900000, 400000, 500000],
      [false, 0, 400000, -400000],
      [false, 300000, 400000, -100000],
    ]);
    expect(rows.reduce((a, r) => a + r.balance, 0)).toBe(0);
    expect(await s.text()).toEqual(["An trả Tôi 400.000đ", "Bình trả Tôi 100.000đ"]);
  });

  it("AC1: variant where only Bình pays", async () => {
    const s = await setup();
    await s.spend(600000, s.binh);
    expect(await s.text()).toEqual(["An trả Tôi 200.000đ", "Tôi trả Bình 400.000đ"]);
  });

  it("AC2: markPaid zeroes one member only", async () => {
    const s = await setup();
    await s.spend(900000, s.me);
    await s.spend(300000, s.binh);
    const p = await s.st.markPaid(s.g.id, s.an, 400000);
    expect(p.direction).toBe("pay_to_me");
    expect((await s.bal(s.an)).balance).toBe(0);
    expect((await s.bal(s.me)).balance).toBe(100000);
    expect((await s.bal(s.binh)).balance).toBe(-100000);
    expect(await s.text()).toEqual(["Bình trả Tôi 100.000đ"]);
    const { rows } = await s.st.getGroupSummary(s.g.id);
    expect(rows.reduce((a, r) => a + r.balance, 0)).toBe(0);
  });

  it("AC2: pay_from_me, partial payments, errors, soft delete", async () => {
    const s = await setup();
    await s.spend(600000, s.binh);
    expect((await s.st.markPaid(s.g.id, s.binh, 100000)).direction).toBe("pay_from_me");
    expect((await s.bal(s.binh)).balance).toBe(300000);
    expect(await code(s.st.markPaid(s.g.id, s.binh, 300001))).toBe("invalid_amount");
    expect(await code(s.st.markPaid(s.g.id, s.binh, 1.5))).toBe("invalid_amount");
    expect(await code(s.st.markPaid(s.g.id, s.binh, 0))).toBe("invalid_amount");
    expect(await code(s.st.markPaid(s.g.id, s.me, 1000))).toBe("member_not_found");
    expect(await code(s.st.markPaid(s.g.id, "nope", 1000))).toBe("member_not_found");
    expect(await code(s.st.markPaid("nope", s.an, 1000))).toBe("not_found");
    await s.st.markPaid(s.g.id, s.binh, 300000);
    expect(await code(s.st.markPaid(s.g.id, s.binh, 1000))).toBe("nothing_to_settle");
    const row = s.db.select().from(settlementPayments).all()[0];
    s.db
      .update(settlementPayments)
      .set({ deleted_at: "2026-11-21T00:00:00Z" })
      .where(eq(settlementPayments.id, row.id))
      .run();
    expect((await s.bal(s.binh)).balance).toBe(row.amount);
  });

  it("AC3: payments never change personal totals or my share", async () => {
    const s = await setup();
    await s.spend(900000, s.me);
    await s.spend(300000, s.binh);
    const snap = async () => ({
      share: await s.exp.myShareByMonth("2026-11"),
      shares: await s.exp.mySharesInMonth("2026-11"),
      list: await s.tx.list(),
    });
    const before = await snap();
    await s.st.markPaid(s.g.id, s.an, 400000);
    expect(await snap()).toEqual(before);
  });

  it("AC4: group without expenses", async () => {
    const s = await setup();
    const { rows, items } = await s.st.getGroupSummary(s.g.id);
    expect(rows).toHaveLength(3);
    expect(rows.every((r) => r.paid === 0 && r.owed === 0 && r.balance === 0)).toBe(true);
    expect(items).toEqual([]);
    expect(await code(s.st.getGroupSummary("nope"))).toBe("not_found");
  });

  it("AC5: listMemberExpenses", async () => {
    const s = await setup();
    const a = await s.spend(300000, s.binh, [s.me, s.an], "2026-11-18T08:00:00Z");
    const b = await s.spend(300000, s.me, [s.me, s.binh], "2026-11-19T08:00:00Z");
    await s.spend(100000, s.me, [s.me, s.an], "2026-11-20T08:00:00Z");
    const gone = await s.spend(90000, s.me, [s.me, s.binh], "2026-11-21T08:00:00Z");
    await s.tx.softDelete(gone.id);
    const list = await s.st.listMemberExpenses(s.g.id, s.binh);
    expect(list.map((e) => [e.transaction.id, e.paidByMe, e.myShare])).toEqual([
      [b.id, false, 150000],
      [a.id, true, 0],
    ]);
  });
});

describe("partial payments", () => {
  const rawDeleted = async (s: Awaited<ReturnType<typeof setup>>, id: string) =>
    (await s.db.select().from(settlementPayments).where(eq(settlementPayments.id, id)))[0].deleted_at;
  const item = async (s: Awaited<ReturnType<typeof setup>>, id: string) =>
    (await s.st.getGroupSummary(s.g.id)).items.find((i) => i.memberId === id)!;

  it("AC2/AC3: remaining drops, distinct rejection reasons, full payment", async () => {
    const s = await setup();
    await s.spend(1650000, s.me); // Bình and An owe 550000 each
    const before = await s.st.totalReceivable();
    await s.st.markPaid(s.g.id, s.binh, 300000);
    expect(await item(s, s.binh)).toMatchObject({ remaining: 250000, paidAmount: 300000, totalAmount: 550000 });
    expect(await s.st.totalReceivable()).toBe(before - 300000);
    const reason = async (a: number) => {
      try {
        await s.st.markPaid(s.g.id, s.binh, a);
      } catch (e) {
        return (e as GroupError).reason;
      }
    };
    expect(await reason(300000)).toBe("above_remaining");
    expect(await reason(0)).toBe("zero");
    await s.st.markPaid(s.g.id, s.binh, 250000);
    expect(await item(s, s.binh)).toMatchObject({ remaining: 0, fullyPaid: true });
  });

  it("AC4: undo soft-deletes only one payment", async () => {
    const s = await setup();
    await s.spend(900000, s.me);
    const p1 = await s.st.markPaid(s.g.id, s.binh, 200000);
    const p2 = await s.st.markPaid(s.g.id, s.binh, 100000);
    await s.st.undoPayment(p2.id);
    expect(await rawDeleted(s, p2.id)).not.toBeNull();
    expect(await rawDeleted(s, p1.id)).toBeNull();
    expect((await s.st.listPayments(s.g.id, s.binh)).map((p) => p.id)).toEqual([p1.id]);
    expect((await item(s, s.binh)).remaining).toBe(100000);
    expect(await code(s.st.undoPayment(p2.id))).toBe("payment_not_found");
  });

  it("AC5: pay_from_me partial", async () => {
    const s = await setup();
    await s.spend(200000, s.an, [s.me, s.an]);
    await s.st.markPaid(s.g.id, s.an, 40000);
    expect(await item(s, s.an)).toMatchObject({
      direction: "pay_from_me",
      remaining: 60000,
      fullyPaid: false,
    });
  });

  it("group exchange rate: locked by a live payment, unlocked by undo, other groups unaffected (#876)", async () => {
    const s = await setup();
    expect(s.g.exchange_rate).toBeNull();
    await s.spend(900000, s.me);
    const other = await s.groups.createGroup({ name: "Khác", currency: "JPY" });

    expect((await s.groups.updateGroup(s.g.id, { exchange_rate: 1_705_000 })).exchange_rate).toBe(1_705_000);
    expect(await s.groups.groupHasPayments(s.g.id)).toBe(false);

    const p = await s.st.markPaid(s.g.id, s.an, 100000);
    expect(await s.groups.groupHasPayments(s.g.id)).toBe(true);
    expect(await s.groups.groupHasPayments(other.id)).toBe(false);
    expect(await code(s.groups.updateGroup(s.g.id, { exchange_rate: 2_000_000 }))).toBe("exchange_rate_locked");
    expect((await s.groups.getGroup(s.g.id)).exchange_rate).toBe(1_705_000);
    // Same value and other fields stay allowed.
    expect((await s.groups.updateGroup(s.g.id, { exchange_rate: 1_705_000, name: "B" })).name).toBe("B");
    // A payment elsewhere doesn't lock this group.
    expect((await s.groups.updateGroup(other.id, { exchange_rate: 5_000 })).exchange_rate).toBe(5_000);

    await s.st.undoPayment(p.id);
    expect(await s.groups.groupHasPayments(s.g.id)).toBe(false);
    expect((await s.groups.updateGroup(s.g.id, { exchange_rate: 2_000_000 })).exchange_rate).toBe(2_000_000);
  });
});

describe("foreign-currency group (#879)", () => {
  async function usd(rate: number | null = 260_000_000) {
    const { db } = openTestDb();
    const d = db as unknown as AnyDb;
    const groups = createGroupRepository(d);
    const exp = createGroupExpenseRepository(d);
    const st = createSettlementRepository(d);
    await createProfileRepository(d).setDisplayName("Hoàng");
    const g = await groups.createGroup({ name: "Mỹ", members: ["An", "Bình"], currency: "USD", exchange_rate: rate });
    const [me, an, binh] = g.members.map((m) => m.id);
    const spend = (amount: number, payer: string, who: string[]) =>
      exp.createGroupExpense({
        groupId: g.id,
        amount,
        payerMemberId: payer,
        splitMode: "equal",
        shares: who.map((memberId) => ({ memberId })),
        occurredAt: "2026-11-20T08:00:00Z",
      });
    return { st, g, me, an, binh, spend };
  }
  const itemOf = async (s: Awaited<ReturnType<typeof usd>>, id: string) => {
    const r = await s.st.getVndSettlement(s.g.id);
    return r.kind === "vnd" ? r.items.find((i) => i.memberId === id) : undefined;
  };

  it("AC1/AC2: 923.000đ, pay 500.000đ in VND, bounds, undo", async () => {
    const s = await usd();
    await s.spend(7100, s.me, [s.me, s.binh]);
    expect((await itemOf(s, s.binh))?.remaining).toBe(923_000);
    const p = await s.st.markPaid(s.g.id, s.binh, 500_000);
    expect(p.currency).toBe("VND");
    expect(p.direction).toBe("pay_to_me");
    expect((await itemOf(s, s.binh))?.remaining).toBe(423_000);
    expect(await code(s.st.markPaid(s.g.id, s.binh, 0))).toBe("invalid_amount");
    expect(await code(s.st.markPaid(s.g.id, s.binh, 423_001))).toBe("invalid_amount");
    await s.st.undoPayment(p.id);
    expect((await itemOf(s, s.binh))?.remaining).toBe(923_000);
  });

  it("AC3: Tôi trả An 260.000đ with a partial payment", async () => {
    const s = await usd();
    await s.spend(2000, s.an, [s.me, s.an]);
    expect(await itemOf(s, s.an)).toMatchObject({ direction: "pay_from_me", remaining: 260_000 });
    const p = await s.st.markPaid(s.g.id, s.an, 100_000);
    expect(p.direction).toBe("pay_from_me");
    expect((await itemOf(s, s.an))?.remaining).toBe(160_000);
  });

  it("AC4: no rate → no_rate and markPaid throws", async () => {
    const s = await usd(null);
    await s.spend(2000, s.an, [s.me, s.an]);
    expect(await s.st.getVndSettlement(s.g.id)).toEqual({ kind: "no_rate" });
    expect(await code(s.st.markPaid(s.g.id, s.an, 1000))).toBe("exchange_rate_missing");
  });

  it("AC5: VND group items equal getGroupSummary items", async () => {
    const s = await setup();
    await s.spend(900000, s.me);
    await s.st.markPaid(s.g.id, s.an, 100000);
    const r = await s.st.getVndSettlement(s.g.id);
    expect(r).toEqual({ kind: "vnd", items: (await s.st.getGroupSummary(s.g.id)).items });
  });
});
