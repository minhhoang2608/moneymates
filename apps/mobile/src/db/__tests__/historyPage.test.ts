import { DEFAULT_CATEGORIES } from "../../lib/category/defaults";
import { createGroupExpenseRepository, createGroupRepository, createTransactionRepository } from "../repositories";
import type { AnyDb } from "../seed";
import { openTestDb } from "../testing/testDb";

const food = DEFAULT_CATEGORIES.find((c) => c.name === "Ăn uống")!.id;
const move = DEFAULT_CATEGORIES.find((c) => c.name === "Di chuyển")!.id;

async function setup() {
  const { db } = openTestDb();
  const d = db as unknown as AnyDb;
  const groups = createGroupRepository(d);
  const exp = createGroupExpenseRepository(d);
  const tx = createTransactionRepository(d);
  const g = await groups.createGroup({ name: "Đà Lạt", members: ["An"] });
  const g2 = await groups.createGroup({ name: "Nhà", members: ["Bình"] });
  const add = (
    group: typeof g,
    amount: number,
    occurredAt: string,
    note = "",
    categoryId = food,
    payer = group.members[0].id,
  ) =>
    exp.createGroupExpense({
      groupId: group.id,
      amount,
      payerMemberId: payer,
      splitMode: "equal",
      shares: group.members.map((m) => ({ memberId: m.id })),
      occurredAt,
      note,
      categoryId,
    });
  return { d, groups, exp, tx, g, g2, add };
}

describe("transactions.listHistoryPage (#545)", () => {
  jest.setTimeout(60_000);
  it("AC1: group + category + diacritic-insensitive-case search returns only matches with my share", async () => {
    const { tx, g, g2, add } = await setup();
    await add(g, 400_000, "2026-12-05T03:00:00.000Z", "Lẩu bò");
    await add(g, 100_000, "2026-12-05T04:00:00.000Z", "lẩu nấm", move);
    await add(g, 90_000, "2026-12-05T05:00:00.000Z", "phở");
    await add(g2, 80_000, "2026-12-05T06:00:00.000Z", "LẨU nhà");
    const page = await tx.listHistoryPage({ groupOnly: true, groupId: g.id, categoryId: food, search: "LẨU" });
    expect(page.rows.map((r) => r.note)).toEqual(["Lẩu bò"]);
    expect(page.rows[0].my_share).toBe(200_000);
    expect(page.rows[0].payerName).toBe(g.members[0].name);
    expect(page.cursor).toBeNull();
  });

  it("#805: payerIsMe is true for the is_me member stored with an empty name, false otherwise", async () => {
    const { tx, g, add } = await setup();
    const me = g.members.find((m) => m.isMe)!;
    const other = g.members.find((m) => !m.isMe)!;
    await add(g, 10_000, "2026-12-05T03:00:00.000Z", "mine", food, me.id);
    await add(g, 20_000, "2026-12-05T04:00:00.000Z", "theirs", food, other.id);
    const rows = (await tx.listHistoryPage({})).rows;
    expect(rows.find((r) => r.note === "mine")).toMatchObject({ payerIsMe: true, payerName: "" });
    expect(rows.find((r) => r.note === "theirs")).toMatchObject({ payerIsMe: false, payerName: "An" });
    const found = (await tx.listHistoryPage({ search: "mine" })).rows;
    expect(found.map((r) => r.payerIsMe)).toEqual([true]);
  });

  it("AC2: day filter uses Vietnam local-day bounds", async () => {
    const { tx, g, add } = await setup();
    await add(g, 10_000, "2026-12-04T16:59:00.000Z", "before");
    await add(g, 20_000, "2026-12-04T17:00:00.000Z", "start");
    await add(g, 30_000, "2026-12-05T16:59:00.000Z", "end");
    await add(g, 40_000, "2026-12-05T17:00:00.000Z", "after");
    const page = await tx.listHistoryPage({ from: "2026-12-04T17:00:00.000Z", to: "2026-12-05T17:00:00.000Z" });
    expect(page.rows.map((r) => r.note).sort()).toEqual(["end", "start"]);
  });

  it("AC5: hides deleted rows, deleted groups, personal and income rows", async () => {
    const { tx, groups, g, g2, add, d } = await setup();
    const live = await add(g, 10_000, "2026-12-05T03:00:00.000Z", "live");
    const gone = await add(g, 20_000, "2026-12-05T04:00:00.000Z", "gone");
    await add(g2, 30_000, "2026-12-05T05:00:00.000Z", "in deleted group");
    await tx.softDelete(gone.id);
    await groups.deleteGroup(g2.id);
    await tx.create({
      type: "expense",
      amount: 5_000,
      occurred_at: "2026-12-05T06:00:00.000Z",
      note: "personal",
      category_id: food,
    });
    void d;
    const page = await tx.listHistoryPage({ groupOnly: true });
    expect(page.rows.map((r) => r.id)).toEqual([live.id]);
  });

  it("pages are disjoint, ordered, never split a day, and the last cursor is null", async () => {
    const { tx, g, add } = await setup();
    for (let i = 0; i < 25; i++) {
      const day = String(1 + Math.floor(i / 5)).padStart(2, "0");
      await add(g, 10_000 + i, `2026-12-${day}T0${i % 5}:00:00.000Z`, `n${i}`);
    }
    const full = await tx.listHistoryPage({ groupOnly: true }, null, 1000);
    expect(full.rows).toHaveLength(25);
    const seen: string[] = [];
    let cursor = null as Awaited<ReturnType<typeof tx.listHistoryPage>>["cursor"];
    let pages = 0;
    do {
      const p = await tx.listHistoryPage({ groupOnly: true }, cursor, 7);
      pages++;
      seen.push(...p.rows.map((r) => r.id));
      // whole days only: each page holds a multiple of 5 rows here
      expect(p.rows.length % 5).toBe(0);
      cursor = p.cursor;
    } while (cursor);
    expect(pages).toBe(3);
    expect(seen).toEqual(full.rows.map((r) => r.id));
    expect(new Set(seen).size).toBe(25);
  });

  it("search across scan chunk boundaries skips nothing", async () => {
    const { tx, g, add } = await setup();
    for (let i = 0; i < 450; i++) {
      await add(
        g,
        1_000,
        new Date(Date.UTC(2026, 11, 1, 0, 0, 0) + i * 60_000).toISOString(),
        i % 100 === 0 ? "lẩu" : "x",
      );
    }
    const all: string[] = [];
    let cursor = null as Awaited<ReturnType<typeof tx.listHistoryPage>>["cursor"];
    do {
      const p = await tx.listHistoryPage({ groupOnly: true, search: "lẩu" }, cursor, 2);
      all.push(...p.rows.map((r) => r.id));
      cursor = p.cursor;
    } while (cursor);
    expect(all).toHaveLength(5);
  });
});
