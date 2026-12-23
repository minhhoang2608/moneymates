import { buildPerfDataset } from "../perf/perfDataset";
import { seedPerfData } from "../perf/seedPerfData";
import { createGroupExpenseRepository, createGroupRepository } from "../repositories";
import type { AnyDb } from "../seed";
import { openTestDb } from "../testing/testDb";

it("the group spending queries use the group index and agree with each other on 5.000 expenses", async () => {
  const { sqlite, db: testDb } = openTestDb();
  const db = testDb as unknown as AnyDb;
  await seedPerfData(db, buildPerfDataset({ endMonth: "2026-12" }));
  const repo = createGroupExpenseRepository(db);
  const [group] = await createGroupRepository(db).listGroups();

  const captured: string[] = [];
  const prepare = sqlite.prepare.bind(sqlite);
  const spy = jest.spyOn(sqlite, "prepare").mockImplementation(((source: string) => {
    captured.push(source);
    return prepare(source);
  }) as typeof sqlite.prepare);
  const whole = await repo.spentInGroup(group.id);
  const parts = await Promise.all(
    (["category", "payer", "day"] as const).map((by) => repo.spentInGroupBy(group.id, by)),
  );
  const largest = await repo.listSpentInGroup(group.id, { order: "largest", limit: 5 });
  spy.mockRestore();

  expect(captured).toHaveLength(5); // one query each
  for (const query of captured) {
    const params = Array(query.split("?").length - 1).fill(1);
    const plan = sqlite.prepare(`explain query plan ${query}`).all(...params) as { detail: string }[];
    expect(plan.map((r) => r.detail).join("\n")).toMatch(/SEARCH transactions USING INDEX transactions_group_id/);
  }

  expect(whole.count).toBeGreaterThan(100);
  expect(whole.total).toBe(await repo.groupTotal(group.id));
  for (const list of parts) {
    expect(list.reduce((s, p) => s + p.total, 0)).toBe(whole.total);
    expect(list.reduce((s, p) => s + p.count, 0)).toBe(whole.count);
  }
  const [day] = parts[2];
  expect(await repo.spentInGroup(group.id, { date: day.key })).toEqual({ total: day.total, count: day.count });
  expect(largest.map((e) => e.amount)).toEqual(largest.map((e) => e.amount).sort((a, b) => b - a));
});
