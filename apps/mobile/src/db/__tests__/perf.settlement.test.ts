import { measure } from "@/lib/perf/measure";
import { catId } from "@/testing/repoTestUtils";

import { newId } from "../ids";
import { createGroupRepository, createProfileRepository, createSettlementRepository } from "../repositories";
import type { AnyDb } from "../seed";
import { openTestDb } from "../testing/testDb";

describe("settlement perf (AC6)", () => {
  it("summary after save/undo stays fast with 5000 expenses and 200 payments", async () => {
    const { sqlite, db } = openTestDb();
    const d = db as unknown as AnyDb;
    await createProfileRepository(d).setDisplayName("Hoàng");
    const g = await createGroupRepository(d).createGroup({ name: "Lớn", members: ["An", "Bình"] });
    const [me, an, binh] = g.members.map((m) => m.id);
    const now = "2026-11-01T00:00:00.000Z";
    const insTxn = sqlite.prepare(
      "insert into transactions (id, created_at, updated_at, type, amount, currency, category_id, occurred_at, source, group_id, paid_by_member_id) values (?,?,?,?,?,?,?,?,?,?,?)",
    );
    const insShare = sqlite.prepare(
      "insert into expense_shares (id, created_at, updated_at, transaction_id, member_id, amount) values (?,?,?,?,?,?)",
    );
    const insPay = sqlite.prepare(
      "insert into settlement_payments (id, created_at, updated_at, group_id, member_id, amount, currency, direction, paid_at) values (?,?,?,?,?,?,?,?,?)",
    );
    sqlite.transaction(() => {
      for (let i = 0; i < 5000; i++) {
        const id = newId();
        insTxn.run(id, now, now, "expense", 300, "VND", catId("Ăn uống", "expense"), now, "manual", g.id, me);
        for (const m of [me, an, binh]) insShare.run(newId(), now, now, id, m, 100);
      }
      for (let i = 0; i < 200; i++) insPay.run(newId(), now, now, g.id, an, 10, "VND", "pay_to_me", now);
    })();
    const st = createSettlementRepository(d);
    // #778: one cold sample is flaky on a loaded CI runner, so warm up and compare the median of several runs.
    const timing = await measure("settlement save/undo", async () => {
      const p = await st.markPaid(g.id, binh, 1000);
      await st.getGroupSummary(g.id);
      await st.undoPayment(p.id);
      await st.getGroupSummary(g.id);
    });
    expect(timing.medianMs).toBeLessThan(1000);
    const plan = sqlite
      .prepare("explain query plan select * from settlement_payments where group_id = ? and deleted_at is null")
      .all(g.id) as { detail: string }[];
    expect(plan.map((r) => r.detail).join(" ")).toMatch(/settlement_payments_group_id_deleted_at_idx/);
  });

  it("save plus the reload of Tổng kết stays under 200 ms for a 200-expense trip (#566)", async () => {
    const { sqlite, db } = openTestDb();
    const d = db as unknown as AnyDb;
    await createProfileRepository(d).setDisplayName("Hoàng");
    const names = ["An", "Bình", "Chi", "Dũng", "Hà", "Khoa", "Lan", "Minh", "Nga"];
    const g = await createGroupRepository(d).createGroup({ name: "Đà Lạt", members: names });
    const ids = g.members.map((m) => m.id);
    const now = "2026-12-01T00:00:00.000Z";
    const insTxn = sqlite.prepare(
      "insert into transactions (id, created_at, updated_at, type, amount, currency, category_id, occurred_at, source, group_id, paid_by_member_id) values (?,?,?,?,?,?,?,?,?,?,?)",
    );
    const insShare = sqlite.prepare(
      "insert into expense_shares (id, created_at, updated_at, transaction_id, member_id, amount) values (?,?,?,?,?,?)",
    );
    sqlite.transaction(() => {
      for (let i = 0; i < 200; i++) {
        const id = newId();
        insTxn.run(id, now, now, "expense", 1000, "VND", catId("Ăn uống", "expense"), now, "manual", g.id, ids[0]);
        for (const m of ids) insShare.run(newId(), now, now, id, m, 100);
      }
    })();
    const st = createSettlementRepository(d);
    const reload = () => Promise.all([st.getGroupSummary(g.id), st.latestPayments(g.id)]);
    await reload(); // warm up
    const t0 = performance.now();
    const p = await st.markPaid(g.id, ids[2], 5000);
    const [, latest] = await reload();
    expect(performance.now() - t0).toBeLessThan(200);
    expect([...latest.values()].map((x) => x.id)).toEqual([p.id]);
    const t1 = performance.now();
    await st.undoPayment(p.id);
    await reload();
    expect(performance.now() - t1).toBeLessThan(200);
  });
});
