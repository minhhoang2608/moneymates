import { newId } from "../ids";
import { createTransactionRepository } from "../repositories";
import type { AnyDb } from "../seed";
import { openTestDb } from "../testing/testDb";
import { catId } from "@/testing/repoTestUtils";

const food = catId("Ăn uống", "expense");

describe("Lịch sử paging at 5.000 group expenses (#545 AC3)", () => {
  it("first page and a filtered search page are fast (CI sanity; real target on device)", async () => {
    const { sqlite, db } = openTestDb();
    const now = "2026-11-01T00:00:00.000Z";
    const insertGroup = sqlite.prepare("insert into groups (id, created_at, updated_at, name) values (?,?,?,?)");
    const insertMember = sqlite.prepare(
      "insert into group_members (id, created_at, updated_at, group_id, name, is_me) values (?,?,?,?,?,?)",
    );
    const insertTxn = sqlite.prepare(
      "insert into transactions (id, created_at, updated_at, type, amount, currency, category_id, note, occurred_at, money_source, source, group_id, paid_by_member_id) values (?,?,?,?,?,?,?,?,?,?,?,?,?)",
    );
    const insertShare = sqlite.prepare(
      "insert into expense_shares (id, created_at, updated_at, transaction_id, member_id, amount) values (?,?,?,?,?,?)",
    );
    let target = "";
    sqlite.transaction(() => {
      for (let g = 0; g < 10; g++) {
        const gid = newId();
        if (g === 0) target = gid;
        insertGroup.run(gid, now, now, `Nhóm ${g}`);
        const members = [0, 1].map((i) => {
          const id = newId();
          insertMember.run(id, now, now, gid, `M${i}`, i === 0 ? 1 : 0);
          return id;
        });
        for (let e = 0; e < 500; e++) {
          const id = newId();
          const at = new Date(Date.UTC(2026, 10, 1) + e * 3_600_000 * 1.3).toISOString();
          insertTxn.run(
            id,
            now,
            now,
            "expense",
            200_000,
            "VND",
            food,
            e % 10 === 0 ? "Lẩu" : "cơm",
            at,
            "Tiền mặt",
            "manual",
            gid,
            members[0],
          );
          for (const m of members) insertShare.run(newId(), now, now, id, m, 100_000);
        }
      }
    })();
    const repo = createTransactionRepository(db as unknown as AnyDb);
    let t0 = Date.now();
    const first = await repo.listHistoryPage({ groupOnly: true }, null, 30);
    expect(Date.now() - t0).toBeLessThan(300);
    expect(first.rows.length).toBeGreaterThanOrEqual(30);
    t0 = Date.now();
    const filtered = await repo.listHistoryPage(
      { groupOnly: true, groupId: target, categoryId: food, search: "lẩu" },
      null,
      30,
    );
    expect(Date.now() - t0).toBeLessThan(300);
    expect(filtered.rows.length).toBeGreaterThanOrEqual(30);
  }, 60_000);
});
