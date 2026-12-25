import { DEFAULT_CATEGORIES } from "../../lib/category/defaults";
import { BACKUP_TABLES, type BackupSnapshot } from "../../lib/backup";
import {
  createBackupRepository,
  createBankAccountRepository,
  createCustomCurrencyRepository,
  createGroupExpenseRepository,
  createGroupRepository,
  createPaymentAppPrefsRepository,
  createSettlementRepository,
  createTransactionRepository,
} from "../repositories";
import type { AnyDb } from "../seed";
import { openTestDb } from "../testing/testDb";
import restoreV1 from "./fixtures/restore-v1.json";

const food = DEFAULT_CATEGORIES.find((c) => c.name === "Ăn uống")!.id;

function dump(sqlite: any): Record<string, unknown[]> {
  const out: Record<string, unknown[]> = {};
  for (const t of BACKUP_TABLES) out[t] = sqlite.prepare(`select * from "${t}" order by id`).all();
  return out;
}

async function seed(db: AnyDb, expenses = 10) {
  const groups = createGroupRepository(db);
  const exp = createGroupExpenseRepository(db);
  const g1 = await groups.createGroup({ name: "Đà Lạt", members: ["An", "Bình"] });
  await groups.createGroup({ name: "Nhà trọ", members: ["Chi"] });
  const me = g1.members.find((m) => m.is_me)!;
  for (let i = 0; i < expenses; i++) {
    await exp.createGroupExpense({
      groupId: g1.id,
      amount: 90000 + i * 3000,
      payerMemberId: me.id,
      splitMode: "equal",
      shares: g1.members.map((m) => ({ memberId: m.id })),
      occurredAt: "2026-03-10T05:00:00Z",
      note: `Bữa ${i}`,
    });
  }
  const tx = createTransactionRepository(db);
  for (let i = 0; i < 3; i++) {
    await tx.create({ type: "expense", amount: 20000 + i, category_id: food, occurred_at: "2026-03-01T00:00:00Z" });
  }
  await createBankAccountRepository(db).addAccount({
    bank_bin: "970436",
    account_no: "0123456789",
    account_name: "NGUYEN VAN A",
  });
  await createPaymentAppPrefsRepository(db).setEnabled("momo", true);
  const other = g1.members.find((m) => !m.is_me)!;
  await createSettlementRepository(db).markPaid(g1.id, other.id, 10000);
  return g1;
}

describe("backupRepository", () => {
  it("guard: BACKUP_TABLES covers every user table", () => {
    const { sqlite } = openTestDb();
    const names = (sqlite.prepare("select name from sqlite_master where type='table'").all() as { name: string }[])
      .map((r) => r.name)
      .filter((n) => !n.startsWith("sqlite_") && !n.startsWith("__drizzle"));
    expect([...names].sort()).toEqual([...BACKUP_TABLES].sort());
  });

  it("AC1: export then restore into a fresh db gives identical rows in every table", async () => {
    const a = openTestDb();
    await seed(a.db as unknown as AnyDb);
    const snap = await createBackupRepository(a.db as unknown as AnyDb).exportSnapshot();
    expect(snap.tables.transactions.filter((t) => t.group_id == null)).toHaveLength(3);
    const viaFile: BackupSnapshot = JSON.parse(JSON.stringify(snap));

    const b = openTestDb();
    await createBackupRepository(b.db as unknown as AnyDb).restoreSnapshot(viaFile);
    expect(dump(b.sqlite)).toEqual(dump(a.sqlite));
  });

  it("restore keeps the insertion order that members, shares and settlements are listed in (#652)", async () => {
    const a = openTestDb().db as unknown as AnyDb;
    const names = ["An", "Bình", "Chi", "Dũng", "Hà", "Khoa", "Lan", "Minh", "Nga"];
    const g = await createGroupRepository(a).createGroup({ name: "Đà Lạt", members: names });
    const [me, an, binh] = g.members.map((m) => m.id);
    const all = g.members.map((m) => ({ memberId: m.id }));
    const add = (amount: number, shares: { memberId: string }[], note: string) =>
      createGroupExpenseRepository(a).createGroupExpense({
        groupId: g.id,
        amount,
        payerMemberId: me,
        splitMode: "equal",
        shares,
        occurredAt: "2026-03-10T05:00:00Z",
        note,
      });
    const split = await add(
      1000000,
      [me, an, binh].map((memberId) => ({ memberId })),
      "Khách sạn",
    );
    for (let i = 0; i < 8; i++) await add(100000, all, `Bữa ${i}`);
    // Payments of the same millisecond: only the insertion order tells them apart.
    const now = jest.spyOn(Date.prototype, "toISOString").mockReturnValue("2026-03-11T05:00:00.000Z");
    try {
      for (let i = 1; i <= 8; i++) await createSettlementRepository(a).markPaid(g.id, an, 1000 * i);
    } finally {
      now.mockRestore();
    }
    const view = async (db: AnyDb) => ({
      members: (await createGroupRepository(db).getGroup(g.id)).members.map((m) => m.id),
      shares: (await createGroupExpenseRepository(db).getShares(split.id)).map((x) => [x.member_id, x.amount]),
      expenses: (await createGroupExpenseRepository(db).listGroupExpenses(g.id)).map((x) => x.note),
      summary: await createSettlementRepository(db).getGroupSummary(g.id),
      payments: (await createSettlementRepository(db).listPayments(g.id, an)).map((x) => x.amount),
    });
    const before = await view(a);
    expect(before.payments).toEqual([8000, 7000, 6000, 5000, 4000, 3000, 2000, 1000]);

    const snap = JSON.parse(JSON.stringify(await createBackupRepository(a).exportSnapshot()));
    const b = openTestDb().db as unknown as AnyDb;
    await createBackupRepository(b).restoreSnapshot(snap);
    expect(await view(b)).toEqual(before);

    // The leftover đồng of 1.000.000đ / 3 stays with the same person when the expense is saved again.
    await createGroupExpenseRepository(b).updateGroupExpense(split.id, { note: "Khách sạn 2" });
    expect((await view(b)).shares).toEqual([
      [me, 333334],
      [an, 333333],
      [binh, 333333],
    ]);
  });

  it("AC2: restore replaces existing data", async () => {
    const a = openTestDb();
    await seed(a.db as unknown as AnyDb, 4);
    const snap = await createBackupRepository(a.db as unknown as AnyDb).exportSnapshot();

    const b = openTestDb();
    const bdb = b.db as unknown as AnyDb;
    const extra = await createGroupRepository(bdb).createGroup({ name: "Cũ", members: ["X"] });
    await createTransactionRepository(bdb).create({
      type: "expense",
      amount: 5000,
      category_id: food,
      occurred_at: "2026-01-01T00:00:00Z",
    });
    await createBackupRepository(bdb).restoreSnapshot(snap);
    const ids = (b.sqlite.prepare("select id from groups").all() as { id: string }[]).map((r) => r.id);
    expect(ids).not.toContain(extra.id);
    expect(dump(b.sqlite)).toEqual(dump(a.sqlite));
  });

  it("AC3: a failure midway rolls back row for row", async () => {
    const a = openTestDb();
    await seed(a.db as unknown as AnyDb, 4);
    const snap = await createBackupRepository(a.db as unknown as AnyDb).exportSnapshot();

    const b = openTestDb();
    const bdb = b.db as unknown as AnyDb;
    await createGroupRepository(bdb).createGroup({ name: "Giữ lại", members: ["Y"] });
    const repo = createBackupRepository(bdb);
    await repo.recordBackup("2026-02-01T00:00:00.000Z");
    const before = dump(b.sqlite);

    const nth = snap.tables.transactions[3].id as string;
    b.sqlite.exec(
      `create trigger boom before insert on transactions when new.id = '${nth}' begin select raise(abort, 'injected'); end`,
    );
    await expect(repo.restoreSnapshot(snap)).rejects.toThrow();
    expect(dump(b.sqlite)).toEqual(before);
    b.sqlite.exec("drop trigger boom");

    const bad: BackupSnapshot = JSON.parse(JSON.stringify(snap));
    bad.tables.expense_shares[2].amount = -1;
    await expect(repo.restoreSnapshot(bad)).rejects.toThrow();
    expect(dump(b.sqlite)).toEqual(before);
    expect(await repo.getLastBackupAt()).toBe("2026-02-01T00:00:00.000Z");
  });

  it("AC4: a version-1 snapshot fixture restores on the current schema", async () => {
    const { db, sqlite } = openTestDb();
    const d = db as unknown as AnyDb;
    await createBackupRepository(d).restoreSnapshot(restoreV1 as unknown as BackupSnapshot, 1);
    const groups = await createGroupRepository(d).listGroups();
    expect(groups.length).toBeGreaterThan(0);
    const list = await createGroupExpenseRepository(d).listGroupExpenses(groups[0].id);
    expect(list.length).toBeGreaterThan(0);
    // rows pointing at missing files do not break reads
    expect(sqlite.prepare("select count(*) c from transactions where photo_uri is not null").get()).toEqual({ c: 1 });
    expect(await createTransactionRepository(d).list({})).toBeDefined();
  });

  it("AC5: an old backup without groups.currency restores every group as VND", async () => {
    const { db } = openTestDb();
    const d = db as unknown as AnyDb;
    const snap = restoreV1 as unknown as BackupSnapshot;
    expect(snap.tables.groups.every((g) => !("currency" in g))).toBe(true);
    await createBackupRepository(d).restoreSnapshot(snap, 1);
    const groups = await createGroupRepository(d).listGroups();
    expect(groups.length).toBeGreaterThan(0);
    expect(groups.every((g) => g.currency === "VND")).toBe(true);
  });

  it("AC5: a USD group round-trips through export and restore", async () => {
    const a = openTestDb();
    const ga = createGroupRepository(a.db as unknown as AnyDb);
    const g = await ga.createGroup({ name: "Seoul", currency: "USD" });
    const snap: BackupSnapshot = JSON.parse(
      JSON.stringify(await createBackupRepository(a.db as unknown as AnyDb).exportSnapshot()),
    );
    const b = openTestDb();
    await createBackupRepository(b.db as unknown as AnyDb).restoreSnapshot(snap);
    expect((await createGroupRepository(b.db as unknown as AnyDb).getGroup(g.id)).currency).toBe("USD");
  });

  it("AC4: a group exchange rate round-trips; an old backup restores with null (#876)", async () => {
    const a = openTestDb();
    const ga = createGroupRepository(a.db as unknown as AnyDb);
    const g = await ga.createGroup({ name: "Tokyo", currency: "JPY", exchange_rate: 1_705_000 });
    const snap: BackupSnapshot = JSON.parse(
      JSON.stringify(await createBackupRepository(a.db as unknown as AnyDb).exportSnapshot()),
    );
    const b = openTestDb();
    await createBackupRepository(b.db as unknown as AnyDb).restoreSnapshot(snap);
    expect((await createGroupRepository(b.db as unknown as AnyDb).getGroup(g.id)).exchange_rate).toBe(1_705_000);

    const c = openTestDb();
    const d = c.db as unknown as AnyDb;
    const old = restoreV1 as unknown as BackupSnapshot;
    expect(old.tables.groups.every((r) => !("exchange_rate" in r))).toBe(true);
    await createBackupRepository(d).restoreSnapshot(old, 1);
    const groups = await createGroupRepository(d).listGroups();
    expect(groups.length).toBeGreaterThan(0);
    expect(groups.every((r) => r.exchange_rate === null)).toBe(true);
  });

  it("AC4: upgrade runs before insert and newer versions are rejected untouched", async () => {
    const { db, sqlite } = openTestDb();
    const repo = createBackupRepository(db as unknown as AnyDb);
    const before = dump(sqlite);
    await expect(repo.restoreSnapshot(restoreV1 as unknown as BackupSnapshot, 99)).rejects.toThrow("newer");
    await expect(repo.restoreSnapshot({ schemaVersion: "x" } as unknown as BackupSnapshot)).rejects.toThrow();
    expect(dump(sqlite)).toEqual(before);
  });

  it("drops unknown columns and falls back to defaults for missing ones", async () => {
    const { db, sqlite } = openTestDb();
    const snap: BackupSnapshot = JSON.parse(JSON.stringify(restoreV1));
    snap.tables.groups[0].legacy_field = "x";
    await createBackupRepository(db as unknown as AnyDb).restoreSnapshot(snap);
    expect(sqlite.prepare("select count(*) c from groups").get()).toEqual({ c: snap.tables.groups.length });
  });

  it("AC5: last_backup_at is set by recordBackup and kept by a successful restore", async () => {
    const a = openTestDb();
    await seed(a.db as unknown as AnyDb, 2);
    const snap = await createBackupRepository(a.db as unknown as AnyDb).exportSnapshot();
    const repo = createBackupRepository(a.db as unknown as AnyDb);
    expect(await repo.getLastBackupAt()).toBeNull();
    await repo.recordBackup("2026-05-05T10:00:00.000Z");
    expect(await repo.getLastBackupAt()).toBe("2026-05-05T10:00:00.000Z");

    const b = openTestDb();
    const brepo = createBackupRepository(b.db as unknown as AnyDb);
    await brepo.recordBackup("2026-06-06T10:00:00.000Z");
    await brepo.restoreSnapshot(snap);
    expect(await brepo.getLastBackupAt()).toBe("2026-06-06T10:00:00.000Z");
  });

  it("5,000 expenses export and restore in one transaction in reasonable time", async () => {
    const a = openTestDb();
    const d = a.db as unknown as AnyDb;
    const g = await createGroupRepository(d).createGroup({ name: "Lớn", members: ["A", "B"] });
    const now = "2026-03-10T05:00:00.000Z";
    const ins = a.sqlite.prepare(
      "insert into transactions (id, created_at, updated_at, type, amount, currency, category_id, note, occurred_at, money_source, source, group_id, paid_by_member_id, split_mode) values (?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    );
    const insShare = a.sqlite.prepare(
      "insert into expense_shares (id, created_at, updated_at, transaction_id, member_id, amount) values (?,?,?,?,?,?)",
    );
    const me = g.members[0].id;
    a.sqlite.exec("begin");
    for (let i = 0; i < 5000; i++) {
      ins.run(`t${i}`, now, now, "expense", 1000, "VND", food, "", now, "Tiền mặt", "manual", g.id, me, "equal");
      insShare.run(`s${i}`, now, now, `t${i}`, me, 1000);
    }
    a.sqlite.exec("commit");
    const t0 = Date.now();
    const snap = await createBackupRepository(d).exportSnapshot();
    const b = openTestDb();
    await createBackupRepository(b.db as unknown as AnyDb).restoreSnapshot(snap);
    expect(Date.now() - t0).toBeLessThan(10000);
    expect(b.sqlite.prepare("select count(*) c from transactions").get()).toEqual({ c: 5000 });
  });
});

describe("restore chunk sizing", () => {
  it("restores every row of a wide table in 999-variable chunks", async () => {
    const a = openTestDb();
    const d = a.db as unknown as AnyDb;
    const g = await createGroupRepository(d).createGroup({ name: "Rộng", members: ["A", "B"] });
    const now = "2026-03-10T05:00:00.000Z";
    const ins = a.sqlite.prepare(
      "insert into transactions (id, created_at, updated_at, type, amount, currency, category_id, note, occurred_at, money_source, source, group_id, paid_by_member_id, split_mode) values (?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    );
    a.sqlite.exec("begin");
    for (let i = 0; i < 1500; i++)
      ins.run(
        `w${i}`,
        now,
        now,
        "expense",
        i + 1,
        "VND",
        food,
        "",
        now,
        "Tiền mặt",
        "manual",
        g.id,
        g.members[0].id,
        "equal",
      );
    a.sqlite.exec("commit");
    const snap = await createBackupRepository(d).exportSnapshot();
    const b = openTestDb();
    await createBackupRepository(b.db as unknown as AnyDb).restoreSnapshot(snap);
    expect(b.sqlite.prepare("select count(*) c, sum(amount) s from transactions").get()).toEqual({
      c: 1500,
      s: (1500 * 1501) / 2,
    });
  });

  it("custom currencies and a group in them survive export and restore (#883)", async () => {
    const a = openTestDb().db as unknown as AnyDb;
    await createCustomCurrencyRepository(a).addCurrency({ code: "LAK", name: "Kíp Lào", decimals: 0 });
    const groups = createGroupRepository(a);
    const g = await groups.createGroup({ name: "Viêng Chăn", members: ["An"], currency: "LAK" });
    const me = g.members.find((m) => m.is_me)!;
    await createGroupExpenseRepository(a).createGroupExpense({
      groupId: g.id,
      amount: 150000,
      payerMemberId: me.id,
      splitMode: "equal",
      shares: g.members.map((m) => ({ memberId: m.id })),
      occurredAt: "2026-03-10T05:00:00Z",
      note: "Cơm",
    });
    const snap = JSON.parse(JSON.stringify(await createBackupRepository(a).exportSnapshot()));

    const b = openTestDb().db as unknown as AnyDb;
    await createBackupRepository(b).restoreSnapshot(snap);
    expect(await createCustomCurrencyRepository(b).list()).toEqual([
      { code: "LAK", nameVi: "Kíp Lào", minorDigits: 0 },
    ]);
    const restored = (await createGroupRepository(b).listGroups())[0] as any;
    expect(restored.currency).toBe("LAK");
    expect(restored.total).toBe(150000);
  });

  it("a snapshot without custom_currencies restores with none (#883)", async () => {
    const a = openTestDb().db as unknown as AnyDb;
    await createBackupRepository(a).restoreSnapshot(restoreV1 as unknown as BackupSnapshot);
    expect(await createCustomCurrencyRepository(a).list()).toEqual([]);
  });

  describe("batched restore (#1050)", () => {
    it("restores a large snapshot identically with at most two prepared statements per table", async () => {
      const a = openTestDb();
      await seed(a.db as unknown as AnyDb, 300);
      const snap = JSON.parse(JSON.stringify(await createBackupRepository(a.db as unknown as AnyDb).exportSnapshot()));
      const b = openTestDb();
      const prepare = jest.spyOn(b.sqlite, "prepare");
      const calls: [number, number][] = [];
      await createBackupRepository(b.db as unknown as AnyDb).restoreSnapshot(snap, 1, {
        onProgress: (d, t) => calls.push([d, t]),
      });
      expect(dump(b.sqlite)).toEqual(dump(a.sqlite));
      const inserts = prepare.mock.calls.filter(([s]) => String(s).startsWith("insert into")).length;
      expect(inserts).toBeLessThanOrEqual(BACKUP_TABLES.length * 2);
      const total = calls[0]![1];
      expect(calls[0]![0]).toBe(0);
      expect(calls[calls.length - 1]).toEqual([total, total]);
      for (let i = 1; i < calls.length; i++) expect(calls[i]![0]).toBeGreaterThanOrEqual(calls[i - 1]![0]);
    });

    it("reports timings for delete, each non-empty table, yields, settings and total (#1071)", async () => {
      const a = openTestDb();
      await seed(a.db as unknown as AnyDb, 20);
      const snap = JSON.parse(JSON.stringify(await createBackupRepository(a.db as unknown as AnyDb).exportSnapshot()));
      const b = openTestDb();
      const steps: Record<string, number> = {};
      await createBackupRepository(b.db as unknown as AnyDb).restoreSnapshot(snap, 1, {
        onStep: (s, ms) => (steps[s] = ms),
      });
      for (const k of ["delete", "yield", "settings", "total"]) expect(steps[k]).toBeGreaterThanOrEqual(0);
      for (const t of BACKUP_TABLES) {
        if (snap.tables[t]?.length) expect(steps[`insert ${t}`]).toBeGreaterThanOrEqual(0);
      }
    });

    it("inserts 2,000 rows per native call and yields rarely (#1071)", async () => {
      const a = openTestDb();
      const snap = await createBackupRepository(a.db as unknown as AnyDb).exportSnapshot();
      const ts = "2026-03-10T05:00:00.000Z";
      const ROWS = 4500;
      snap.tables.groups = Array.from({ length: ROWS }, (_, i) => ({
        id: `g${i}`,
        created_at: ts,
        updated_at: ts,
        deleted_at: null,
        owner_id: null,
        name: `Nhóm ${i}`,
        currency: "VND",
      })) as any;
      const b = openTestDb();
      const stmtProto = Object.getPrototypeOf(b.sqlite.prepare("select 1"));
      const run = jest.spyOn(stmtProto, "run");
      const timers = jest.spyOn(globalThis, "setTimeout");
      const calls: [number, number][] = [];
      await createBackupRepository(b.db as unknown as AnyDb).restoreSnapshot(snap, 1, {
        onProgress: (d, t) => calls.push([d, t]),
      });
      const yields = timers.mock.calls.filter(([, ms]) => ms === 0).length;
      // Batched insert executions carry one JSON array of rows.
      const packed = run.mock.calls.filter(([arg]) => typeof arg === "string" && arg.startsWith("[["));
      run.mockRestore();
      timers.mockRestore();

      const chunks = Math.ceil(ROWS / 2000);
      expect(b.sqlite.prepare("select count(*) c from groups").get()).toEqual({ c: ROWS });
      expect(packed.length).toBeLessThanOrEqual(chunks + BACKUP_TABLES.length);
      expect(packed.length).toBeGreaterThanOrEqual(chunks);
      // One progress call per chunk, plus the initial 0, ending at the total.
      expect(calls.length).toBe(packed.length + 1);
      const total = calls[0]![1];
      expect(calls[calls.length - 1]).toEqual([total, total]);
      // The whole restore takes a few ms in memory, so it must not yield once per chunk.
      expect(yields).toBeLessThan(packed.length);
    });

    it("values of every type round-trip exactly through the JSON insert (#1071)", async () => {
      const a = openTestDb();
      const d = a.db as unknown as AnyDb;
      const snap = await createBackupRepository(d).exportSnapshot();
      const now = "2026-03-10T05:00:00.000Z";
      snap.tables.groups = [
        {
          id: "g1",
          created_at: now,
          updated_at: now,
          deleted_at: null,
          owner_id: null,
          name: "Nhóm \"ăn\" 🍜 \\ 'x'",
          currency: "VND",
        } as any,
      ];
      snap.tables.group_members = [
        { id: "m1", created_at: now, updated_at: now, group_id: "g1", name: "0123456789", is_me: 1 } as any,
      ];
      const b = openTestDb();
      await createBackupRepository(b.db as unknown as AnyDb).restoreSnapshot(snap, 1);
      const g = b.sqlite.prepare("select name, deleted_at from groups where id = 'g1'").get() as any;
      expect(g).toEqual({ name: "Nhóm \"ăn\" 🍜 \\ 'x'", deleted_at: null });
      const m = b.sqlite.prepare("select name, typeof(name) t, is_me from group_members where id = 'm1'").get() as any;
      expect(m).toEqual({ name: "0123456789", t: "text", is_me: 1 });
    });

    it("a failure in a later table keeps the old data and last_backup_at", async () => {
      const a = openTestDb();
      await seed(a.db as unknown as AnyDb, 4);
      const snap = await createBackupRepository(a.db as unknown as AnyDb).exportSnapshot();
      const b = openTestDb();
      const bdb = b.db as unknown as AnyDb;
      await createGroupRepository(bdb).createGroup({ name: "Giữ lại", members: ["Y"] });
      const repo = createBackupRepository(bdb);
      await repo.recordBackup("2026-02-01T00:00:00.000Z");
      const before = dump(b.sqlite);
      const bad: BackupSnapshot = JSON.parse(JSON.stringify(snap));
      const last = [...BACKUP_TABLES].reverse().find((t) => bad.tables[t]?.length)!;
      bad.tables[last]![0]!.id = null;
      await expect(repo.restoreSnapshot(bad)).rejects.toThrow();
      expect(dump(b.sqlite)).toEqual(before);
      expect(await repo.getLastBackupAt()).toBe("2026-02-01T00:00:00.000Z");
    });
  });
});
