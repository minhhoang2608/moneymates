import { DEFAULT_CATEGORIES } from "@/lib/category/defaults";
import { computeTripRecap } from "@/lib/group/tripRecap";

import { newId } from "../ids";
import { createGroupExpenseRepository } from "../repositories";
import type { AnyDb } from "../seed";
import { openTestDb } from "../testing/testDb";

const food = DEFAULT_CATEGORIES.find((c) => c.name === "Ăn uống" && c.type === "expense")!.id;
const stay = DEFAULT_CATEGORIES.find((c) => c.name === "Lưu trú" && c.type === "expense")!.id;
const NOW = "2027-01-01T00:00:00.000Z";

/** 30 groups × 4 members, 5.000 group expenses spread evenly, plus a few soft-deleted rows. */
function seed() {
  const { sqlite, db } = openTestDb();
  const insertGroup = sqlite.prepare("insert into groups (id, created_at, updated_at, name) values (?,?,?,?)");
  const insertMember = sqlite.prepare(
    "insert into group_members (id, created_at, updated_at, group_id, name, is_me) values (?,?,?,?,?,?)",
  );
  const insertTxn = sqlite.prepare(
    "insert into transactions (id, created_at, updated_at, deleted_at, type, amount, currency, category_id, note, occurred_at, money_source, source, group_id, paid_by_member_id, split_mode) values (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
  );
  const groupIds: string[] = [];
  const membersOf = new Map<string, string[]>();
  sqlite.transaction(() => {
    for (let g = 0; g < 30; g++) {
      const gid = newId();
      groupIds.push(gid);
      insertGroup.run(gid, NOW, NOW, `Nhóm ${g}`);
      const ids = [0, 1, 2, 3].map((i) => {
        const id = newId();
        insertMember.run(id, NOW, NOW, gid, i === 0 ? "" : `M${i}`, i === 0 ? 1 : 0);
        return id;
      });
      membersOf.set(gid, ids);
    }
    for (let e = 0; e < 5000; e++) {
      const gid = groupIds[e % 30];
      const day = String((e % 28) + 1).padStart(2, "0");
      insertTxn.run(
        newId(),
        NOW,
        NOW,
        null,
        "expense",
        10_000 + (e % 97) * 1_000,
        "VND",
        e % 3 === 0 ? stay : food,
        `Chi ${e}`,
        `2027-01-${day}T03:00:00.000Z`,
        "Tiền mặt",
        "manual",
        gid,
        membersOf.get(gid)![e % 4],
        "equal",
      );
    }
    // Soft-deleted rows in the first group must never come back.
    for (let d = 0; d < 5; d++) {
      insertTxn.run(
        newId(),
        NOW,
        NOW,
        NOW,
        "expense",
        99_000_000,
        "VND",
        food,
        "Đã xoá",
        "2027-01-05T03:00:00.000Z",
        "Tiền mặt",
        "manual",
        groupIds[0],
        membersOf.get(groupIds[0])![0],
        "equal",
      );
    }
  })();
  return { sqlite, repo: createGroupExpenseRepository(db as unknown as AnyDb), groupIds, membersOf };
}

describe("listRecapExpenses (#583)", () => {
  it("AC5: returns only the live expenses of one group, oldest first", async () => {
    const { sqlite, repo, groupIds } = seed();
    const rows = await repo.listRecapExpenses(groupIds[0]);
    const expected = sqlite
      .prepare("select count(*) as n from transactions where group_id = ? and deleted_at is null")
      .get(groupIds[0]) as { n: number };
    expect(rows).toHaveLength(expected.n);
    expect(rows.some((r) => r.amount === 99_000_000)).toBe(false);
    const times = rows.map((r) => r.occurred_at);
    expect([...times].sort()).toEqual(times);
    expect(Object.keys(rows[0]).sort()).toEqual(
      ["amount", "category_id", "id", "note", "occurred_at", "paid_by_member_id"].sort(),
    );
  });

  it("AC6: uses the group_id index and runs in under 50 ms on 30 groups / 5.000 expenses", async () => {
    const { sqlite, repo, groupIds, membersOf } = seed();
    const captured: string[] = [];
    const prepare = sqlite.prepare.bind(sqlite);
    const spy = jest.spyOn(sqlite, "prepare").mockImplementation(((source: string) => {
      captured.push(source);
      return prepare(source);
    }) as typeof sqlite.prepare);
    await repo.listRecapExpenses(groupIds[1]); // warm-up, also captures the SQL
    spy.mockRestore();
    const query = captured.find((s) => /from "transactions"/.test(s))!;
    expect(query).toBeDefined();
    const plan = (
      sqlite.prepare(`explain query plan ${query}`).all(groupIds[1], "expense") as { detail: string }[]
    ).map((r) => r.detail);
    expect(plan.join("\n")).toMatch(/transactions_group_id_deleted_at_idx/);
    for (const line of plan) expect(line).not.toMatch(/^SCAN transactions\b/);

    const t0 = performance.now();
    const rows = await repo.listRecapExpenses(groupIds[2]);
    const elapsed = performance.now() - t0;
    expect(rows.length).toBeGreaterThan(150);
    expect(elapsed).toBeLessThan(50);

    const ids = membersOf.get(groupIds[2])!;
    const recap = computeTripRecap(
      { id: groupIds[2], name: "Nhóm 2", start_date: null, end_date: null },
      ids.map((id, i) => ({ id, name: i === 0 ? "" : `M${i}`, is_me: i === 0 })),
      rows,
      DEFAULT_CATEGORIES.map((c) => ({ id: c.id, name: c.name })),
    )!;
    expect(recap.expenses).toBe(rows.length);
    expect(recap.total).toBe(rows.reduce((s, r) => s + r.amount, 0));
  });
});
