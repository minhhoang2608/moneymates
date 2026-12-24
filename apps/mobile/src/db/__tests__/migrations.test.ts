import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";

import { onboardingRedirect } from "@/lib/onboarding/gate";

import { newBaseRow } from "../columns";
import { createProfileRepository } from "../repositories";
import { appSetting } from "../schema";
import type { AnyDb } from "../seed";

const folder = path.join(__dirname, "..", "migrations");

describe("local migrations", () => {
  it("AC2: apply offline, create base columns, round-trip, and are idempotent", () => {
    const fetchMock = jest.fn(() => {
      throw new Error("network disabled");
    });
    const original = global.fetch;
    global.fetch = fetchMock as unknown as typeof fetch;
    try {
      const sqlite = new Database(":memory:");
      const db = drizzle(sqlite);
      migrate(db, { migrationsFolder: folder });
      migrate(db, { migrationsFolder: folder });

      const cols = (sqlite.pragma("table_info(app_setting)") as { name: string }[]).map((c) => c.name);
      for (const c of ["id", "created_at", "updated_at", "deleted_at", "owner_id"]) {
        expect(cols).toContain(c);
      }

      for (const table of ["profile", "bank_account", "transactions", "groups", "group_members"]) {
        const names = (sqlite.pragma(`table_info(${table})`) as { name: string }[]).map((c) => c.name);
        for (const c of ["id", "created_at", "updated_at", "deleted_at", "owner_id"]) {
          expect(names).toContain(c);
        }
      }

      const txCols = (sqlite.pragma("table_info(transactions)") as { name: string }[]).map((c) => c.name);
      expect(txCols).toContain("group_id");
      expect(txCols).toContain("split_mode");
      const shareCols = (sqlite.pragma("table_info(expense_shares)") as { name: string }[]).map((c) => c.name);
      for (const c of [
        "id",
        "created_at",
        "updated_at",
        "deleted_at",
        "owner_id",
        "transaction_id",
        "member_id",
        "amount",
        "value",
      ]) {
        expect(shareCols).toContain(c);
      }
      const payCols = (sqlite.pragma("table_info(settlement_payments)") as { name: string }[]).map((c) => c.name);
      for (const c of [
        "id",
        "created_at",
        "updated_at",
        "deleted_at",
        "owner_id",
        "group_id",
        "member_id",
        "amount",
        "currency",
        "direction",
        "paid_at",
      ]) {
        expect(payCols).toContain(c);
      }
      const ddl = (
        sqlite.prepare("select sql from sqlite_master where name = 'settlement_payments'").get() as { sql: string }
      ).sql;
      expect(ddl).toContain("settlement_payments_amount_check");
      expect(ddl).toContain("settlement_payments_direction_check");

      db.insert(appSetting)
        .values({ ...newBaseRow(), key: "k", value: JSON.stringify({ a: 1 }) })
        .run();
      const rows = db.select().from(appSetting).all();
      expect(rows).toHaveLength(1);
      expect(rows[0].key).toBe("k");
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      global.fetch = original;
    }
  });

  it("preferences migration: tables, kind check and idempotent seed", () => {
    const sqlite = new Database(":memory:");
    migrate(drizzle(sqlite), { migrationsFolder: folder });
    for (const [table, extra] of [
      ["payment_app_prefs", ["app_key", "sort_order"]],
      ["money_sources", ["name", "kind", "is_default"]],
    ] as const) {
      const names = (sqlite.pragma(`table_info(${table})`) as { name: string }[]).map((c) => c.name);
      for (const c of ["id", "created_at", "updated_at", "deleted_at", "owner_id", ...extra]) {
        expect(names).toContain(c);
      }
    }
    const now = "2026-01-01T00:00:00.000Z";
    expect(() =>
      sqlite
        .prepare("insert into money_sources (id, created_at, updated_at, name, kind) values ('x', ?, ?, 'X', 'crypto')")
        .run(now, now),
    ).toThrow();
    const count = () =>
      (sqlite.prepare("select count(*) as n from money_sources where is_default = 1").get() as { n: number }).n;
    expect(count()).toBe(4);
    const seed = sqlite.prepare("select id, name, kind from money_sources where is_default = 1").all() as {
      id: string;
      name: string;
      kind: string;
    }[];
    const ins = sqlite.prepare(
      "insert or ignore into money_sources (id, created_at, updated_at, name, kind, is_default) values (?, ?, ?, ?, ?, 1)",
    );
    for (const r of seed) ins.run(r.id, now, now, r.name, r.kind);
    expect(count()).toBe(4);
  });

  it("AC4: payment_app_prefs enabled migration is additive and idempotent", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "mig-"));
    fs.cpSync(folder, tmp, { recursive: true });
    const journalPath = path.join(tmp, "meta", "_journal.json");
    const journal = JSON.parse(fs.readFileSync(journalPath, "utf8"));
    const full = { ...journal };
    fs.writeFileSync(journalPath, JSON.stringify({ ...journal, entries: journal.entries.slice(0, 8) }));

    const sqlite = new Database(":memory:");
    const db = drizzle(sqlite);
    migrate(db, { migrationsFolder: tmp });
    const before = (sqlite.pragma("table_info(payment_app_prefs)") as { name: string }[]).map((c) => c.name);
    expect(before).not.toContain("enabled");
    const ts = "2026-01-01T00:00:00.000Z";
    sqlite
      .prepare("insert into payment_app_prefs (id, created_at, updated_at, app_key, sort_order) values (?,?,?,?,?)")
      .run("a", ts, ts, "momo", 0);
    sqlite
      .prepare("insert into payment_app_prefs (id, created_at, updated_at, app_key, sort_order) values (?,?,?,?,?)")
      .run("b", ts, ts, "mb", 1);

    migrate(db, { migrationsFolder: folder });
    migrate(db, { migrationsFolder: folder });
    expect(full.entries.length).toBeGreaterThan(8);
    const after = (sqlite.pragma("table_info(payment_app_prefs)") as { name: string }[]).map((c) => c.name);
    expect(after).toContain("enabled");
    const rows = sqlite.prepare("select app_key, enabled from payment_app_prefs order by sort_order").all();
    expect(rows).toEqual([
      { app_key: "momo", enabled: 1 },
      { app_key: "mb", enabled: 1 },
    ]);
  });
});

describe("hand_offs migration", () => {
  it("has the base columns and every HandOff field, and the CHECKs reject bad values", () => {
    const sqlite = new Database(":memory:");
    migrate(drizzle(sqlite), { migrationsFolder: folder });
    const names = (sqlite.pragma("table_info(hand_offs)") as { name: string }[]).map((c) => c.name);
    for (const c of [
      "id",
      "created_at",
      "updated_at",
      "deleted_at",
      "owner_id",
      "transaction_id",
      "app_id",
      "method",
      "qr_asset_id",
      "started_at",
      "returned_at",
      "paid_signal",
      "qr_deleted_at",
    ]) {
      expect(names).toContain(c);
    }
    sqlite.pragma("foreign_keys = OFF");
    const insert = (method: string, signal: string | null) =>
      sqlite
        .prepare(
          "insert into hand_offs (id, created_at, updated_at, transaction_id, app_id, method, started_at, paid_signal) values (?, 'a', 'a', 't', 'mb', ?, 'a', ?)",
        )
        .run(`id-${Math.random()}`, method, signal);
    expect(() => insert("share", "time")).not.toThrow();
    expect(() => insert("bogus", null)).toThrow();
    expect(() => insert("share", "bogus")).toThrow();
  });

  it("keeps qr_asset_id and qr_deleted_at nullable and re-migrating a populated DB is a no-op", () => {
    const sqlite = new Database(":memory:");
    migrate(drizzle(sqlite), { migrationsFolder: folder });
    const cols = sqlite.pragma("table_info(hand_offs)") as { name: string; notnull: number }[];
    for (const n of ["qr_asset_id", "qr_deleted_at"]) {
      expect(cols.find((c) => c.name === n)?.notnull).toBe(0);
    }
    sqlite.pragma("foreign_keys = OFF");
    sqlite
      .prepare(
        "insert into hand_offs (id, created_at, updated_at, transaction_id, app_id, method, started_at) values ('h1', 'a', 'a', 't', 'mb', 'share', 'a')",
      )
      .run();
    migrate(drizzle(sqlite), { migrationsFolder: folder });
    const row = sqlite.prepare("select * from hand_offs where id = 'h1'").get() as Record<string, unknown>;
    expect(row.qr_asset_id).toBeNull();
    expect(row.qr_deleted_at).toBeNull();
  });
});

describe("receipt migration", () => {
  function truncatedFolder(): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mm-mig-"));
    fs.cpSync(folder, dir, { recursive: true });
    const jp = path.join(dir, "meta", "_journal.json");
    const j = JSON.parse(fs.readFileSync(jp, "utf8"));
    j.entries = j.entries.filter((e: { idx: number }) => e.idx <= 9);
    fs.writeFileSync(jp, JSON.stringify(j));
    return dir;
  }

  it("keeps existing rows and children intact, adds nullable columns, allows source=receipt", () => {
    const sqlite = new Database(":memory:");
    migrate(drizzle(sqlite), { migrationsFolder: truncatedFolder() });
    // The app never enables foreign keys (SQLite default off), but better-sqlite3 does; mirror the app.
    sqlite.pragma("foreign_keys = OFF");
    const now = "2026-01-01T00:00:00.000Z";
    sqlite
      .prepare(
        "insert into category (id, created_at, updated_at, name, type, icon, color) values ('c1', ?, ?, 'x', 'expense', 'i', '#fff')",
      )
      .run(now, now);
    sqlite.prepare("insert into groups (id, created_at, updated_at, name) values ('g1', ?, ?, 'g')").run(now, now);
    sqlite
      .prepare("insert into group_members (id, created_at, updated_at, group_id, name) values ('m1', ?, ?, 'g1', 'me')")
      .run(now, now);
    const ins = sqlite.prepare(
      "insert into transactions (id, created_at, updated_at, type, amount, category_id, occurred_at, source, photo_uri, qr_data, group_id, paid_by_member_id, split_mode) values (?, ?, ?, 'expense', 1000, 'c1', ?, ?, ?, ?, ?, ?, ?)",
    );
    ins.run("t1", now, now, now, "manual", null, null, null, null, null);
    ins.run("t2", now, now, now, "qr", null, "qrdata", null, null, null);
    ins.run("t3", now, now, now, "voice", null, null, null, null, null);
    ins.run("t4", now, now, now, "bill", "file:///b.jpg", null, "g1", "m1", "percent");
    sqlite
      .prepare(
        "insert into expense_shares (id, created_at, updated_at, transaction_id, member_id, amount, value) values ('s1', ?, ?, 't4', 'm1', 1000, 10000)",
      )
      .run(now, now);
    sqlite
      .prepare(
        "insert into hand_offs (id, created_at, updated_at, transaction_id, app_id, method, started_at) values ('h1', ?, ?, 't2', 'mb', 'share', ?)",
      )
      .run(now, now, now);
    const before = sqlite.prepare("select * from transactions order by id").all();

    migrate(drizzle(sqlite), { migrationsFolder: folder });

    const after = sqlite.prepare("select * from transactions order by id").all() as Record<string, unknown>[];
    expect(after).toHaveLength(4);
    after.forEach((row, i) => {
      const { attachment_uri, service_fee, tax, discount, ...rest } = row;
      expect([attachment_uri, service_fee, tax, discount]).toEqual([null, null, null, null]);
      expect(rest).toEqual(before[i]);
    });
    expect(sqlite.pragma("foreign_key_check")).toEqual([]);
    expect(sqlite.prepare("select count(*) n from expense_shares").get()).toEqual({ n: 1 });
    expect(
      (sqlite.prepare("select * from hand_offs where id = 'h1'").get() as Record<string, unknown>).receipt_uri,
    ).toBeNull();
    const idx = sqlite
      .prepare(
        "select name from sqlite_master where type = 'index' and tbl_name = 'transactions' and name not like 'sqlite_autoindex%'",
      )
      .all();
    expect(idx).toHaveLength(4);

    const cols = (t: string) => sqlite.pragma(`table_info(${t})`) as { name: string; notnull: number }[];
    expect(cols("transactions").find((c) => c.name === "attachment_uri")?.notnull).toBe(0);
    expect(cols("hand_offs").find((c) => c.name === "receipt_uri")?.notnull).toBe(0);

    expect(() => ins.run("t5", now, now, now, "receipt", null, null, null, null, null)).not.toThrow();
    expect(() => ins.run("t6", now, now, now, "sms", null, null, null, null, null)).toThrow();

    migrate(drizzle(sqlite), { migrationsFolder: folder });
    expect(sqlite.prepare("select count(*) n from transactions").get()).toEqual({ n: 5 });
  });
});

describe("onboarding migration", () => {
  it("adds a nullable onboarding_completed_at and keeps the existing profile row", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mm-mig-"));
    fs.cpSync(folder, dir, { recursive: true });
    const jp = path.join(dir, "meta", "_journal.json");
    const j = JSON.parse(fs.readFileSync(jp, "utf8"));
    j.entries = j.entries.filter((e: { idx: number }) => e.idx <= 10);
    fs.writeFileSync(jp, JSON.stringify(j));

    const sqlite = new Database(":memory:");
    migrate(drizzle(sqlite), { migrationsFolder: dir });
    const now = "2026-01-01T00:00:00.000Z";
    sqlite
      .prepare(
        "insert into profile (id, created_at, updated_at, display_name, avatar_uri) values ('p1', ?, ?, 'Hoàng', 'file:///a.jpg')",
      )
      .run(now, now);

    migrate(drizzle(sqlite), { migrationsFolder: folder });
    migrate(drizzle(sqlite), { migrationsFolder: folder });

    const col = (sqlite.pragma("table_info(profile)") as { name: string; notnull: number }[]).find(
      (c) => c.name === "onboarding_completed_at",
    );
    expect(col?.notnull).toBe(0);
    const rows = sqlite.prepare("select * from profile").all() as Record<string, unknown>[];
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      display_name: "Hoàng",
      avatar_uri: "file:///a.jpg",
      onboarding_completed_at: null,
    });
  });

  it("a profile that finished onboarding in v1.0.1 stays completed after the v1.1 migrations", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mm-mig-"));
    fs.cpSync(folder, dir, { recursive: true });
    const jp = path.join(dir, "meta", "_journal.json");
    const j = JSON.parse(fs.readFileSync(jp, "utf8"));
    j.entries = j.entries.filter((e: { idx: number }) => e.idx <= 11);
    fs.writeFileSync(jp, JSON.stringify(j));

    const sqlite = new Database(":memory:");
    migrate(drizzle(sqlite), { migrationsFolder: dir });
    const done = "2026-11-20T03:00:00.000Z";
    sqlite
      .prepare(
        "insert into profile (id, created_at, updated_at, display_name, onboarding_completed_at) values ('p1', ?, ?, 'Hoàng', ?)",
      )
      .run(done, done, done);

    migrate(drizzle(sqlite), { migrationsFolder: folder });
    const completedAt = await createProfileRepository(drizzle(sqlite) as unknown as AnyDb).getOnboardingCompletedAt();
    expect(completedAt).toBe(done);
    expect(
      onboardingRedirect({
        loading: false,
        completed: completedAt != null,
        e2e: false,
        override: false,
        pathname: "/",
      }),
    ).toBeNull();
  });

  it("v1.0.1 data survives migrations: counts and rows are identical after migrating again", () => {
    const sqlite = new Database(":memory:");
    const db = drizzle(sqlite);
    migrate(db, { migrationsFolder: folder });
    const now = "2026-11-20T03:00:00.000Z";
    const ins = (table: string, row: Record<string, unknown>) => {
      const keys = Object.keys(row);
      sqlite
        .prepare(`insert into ${table} (${keys.join(",")}) values (${keys.map(() => "?").join(",")})`)
        .run(...Object.values(row));
    };
    const base = (id: string) => ({ id, created_at: now, updated_at: now });
    const cat = (sqlite.prepare("select id from category where type = 'expense' limit 1").get() as { id: string }).id;
    const txn = (id: string, type: string, groupId: string | null) => ({
      ...base(id),
      type,
      amount: 100_000,
      currency: "VND",
      category_id: cat,
      note: "",
      occurred_at: now,
      money_source: "Tiền mặt",
      source: "manual",
      group_id: groupId,
    });
    ins("groups", { ...base("g1"), name: "Nhóm" });
    ins("group_members", { ...base("m1"), group_id: "g1", name: "Tôi", is_me: 1 });
    ins("group_members", { ...base("m2"), group_id: "g1", name: "An", is_me: 0 });
    ins("transactions", txn("t-personal", "expense", null));
    ins("transactions", txn("t-income", "income", null));
    ins("transactions", txn("t-group", "expense", "g1"));
    ins("expense_shares", { ...base("s1"), transaction_id: "t-group", member_id: "m1", amount: 50_000 });
    ins("expense_shares", { ...base("s2"), transaction_id: "t-group", member_id: "m2", amount: 50_000 });

    const tables = (
      sqlite
        .prepare(
          "select name from sqlite_master where type = 'table' and name not like 'sqlite_%' and name not like '\\_\\_%' escape '\\'",
        )
        .all() as { name: string }[]
    ).map((t) => t.name);
    const snapshot = () =>
      Object.fromEntries(tables.map((t) => [t, sqlite.prepare(`select * from ${t} order by rowid`).all()]));
    const before = snapshot();
    expect((before.transactions as unknown[]).length).toBe(3);

    migrate(db, { migrationsFolder: folder });
    const after = snapshot();
    for (const t of tables) expect(after[t].length).toBe(before[t].length);
    expect(after).toEqual(before);
  });
});

describe("expense bill items migration", () => {
  it("AC5: adds the table and bill columns to a v1.0.1 database and keeps every current row", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mm-mig-"));
    fs.cpSync(folder, dir, { recursive: true });
    const jp = path.join(dir, "meta", "_journal.json");
    const j = JSON.parse(fs.readFileSync(jp, "utf8"));
    j.entries = j.entries.filter((e: { idx: number }) => e.idx <= 12);
    fs.writeFileSync(jp, JSON.stringify(j));

    const sqlite = new Database(":memory:");
    migrate(drizzle(sqlite), { migrationsFolder: dir });
    const now = "2026-11-20T03:00:00.000Z";
    const cat = (sqlite.prepare("select id from category where type = 'expense' limit 1").get() as { id: string }).id;
    sqlite.exec(`
      insert into groups (id, created_at, updated_at, name) values ('g1', '${now}', '${now}', 'Nhóm');
      insert into group_members (id, created_at, updated_at, group_id, name, is_me) values ('m1', '${now}', '${now}', 'g1', '', 1);
      insert into transactions (id, created_at, updated_at, type, amount, category_id, occurred_at, group_id, paid_by_member_id, split_mode)
        values ('t1', '${now}', '${now}', 'expense', 100000, '${cat}', '${now}', 'g1', 'm1', 'amount'),
               ('t2', '${now}', '${now}', 'expense', 50000, '${cat}', '${now}', null, null, null);
      insert into expense_shares (id, created_at, updated_at, transaction_id, member_id, amount) values ('s1', '${now}', '${now}', 't1', 'm1', 100000);
    `);
    const tables = (
      sqlite.prepare("select name from sqlite_master where type = 'table' and name not like 'sqlite_%'").all() as {
        name: string;
      }[]
    )
      .map((t) => t.name)
      .filter((n) => !n.startsWith("__drizzle"));
    const snapshot = () =>
      Object.fromEntries(tables.map((t) => [t, sqlite.prepare(`select * from "${t}" order by rowid`).all()]));
    const before = snapshot();

    migrate(drizzle(sqlite), { migrationsFolder: folder });
    const after = snapshot();
    const bill = { service_fee: null, tax: null, discount: null };
    expect(after).toEqual({
      ...before,
      groups: (before.groups as object[]).map((g) => ({ ...g, currency: "VND", exchange_rate: null })),
      transactions: (before.transactions as object[]).map((t) => ({ ...t, ...bill })),
    });
    expect(sqlite.prepare("select count(*) n from expense_bill_items").get()).toEqual({ n: 0 });
  });
});

describe("category spelling migration", () => {
  const HOA_DON = "f2a83ced-7c9f-4ebe-8eb6-6e7b8a3716ce";
  const SUC_KHOE = "eb3a14c0-6b13-4488-9b57-64d9b511df33";

  function truncatedFolder(): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mm-mig-"));
    fs.cpSync(folder, dir, { recursive: true });
    const jp = path.join(dir, "meta", "_journal.json");
    const j = JSON.parse(fs.readFileSync(jp, "utf8"));
    j.entries = j.entries.filter((e: { idx: number }) => e.idx <= 11);
    fs.writeFileSync(jp, JSON.stringify(j));
    return dir;
  }

  const rows = (sqlite: Database.Database) => sqlite.prepare("select * from category order by id").all();

  it("renames defaults only, is idempotent and deletes nothing", () => {
    const sqlite = new Database(":memory:");
    migrate(drizzle(sqlite), { migrationsFolder: truncatedFolder() });
    const old = "2026-01-01T00:00:00.000Z";
    const ins = sqlite.prepare(
      "insert into category (id, created_at, updated_at, name, type, icon, color, is_default) values (?, ?, ?, ?, 'expense', 'i', '#fff', 0)",
    );
    ins.run("u1", old, old, "Sức khỏe mẹ");
    ins.run("u2", old, old, "Hóa đơn");
    const names = (id: string) =>
      (sqlite.prepare("select name from category where id = ?").get(id) as { name: string }).name;
    expect(names(HOA_DON)).toBe("Hóa đơn");
    expect(names(SUC_KHOE)).toBe("Sức khỏe");
    const before = rows(sqlite) as { id: string; updated_at: string }[];

    migrate(drizzle(sqlite), { migrationsFolder: folder });
    expect(names(HOA_DON)).toBe("Hoá đơn");
    expect(names(SUC_KHOE)).toBe("Sức khoẻ");
    expect(names("u1")).toBe("Sức khỏe mẹ");
    expect(names("u2")).toBe("Hóa đơn");
    const after = rows(sqlite) as { id: string; updated_at: string }[];
    expect(after.length).toBe(before.length);
    const changed = after.filter((r, i) => r.updated_at !== before[i].updated_at).map((r) => r.id);
    expect(changed.sort()).toEqual([HOA_DON, SUC_KHOE].sort());

    migrate(drizzle(sqlite), { migrationsFolder: folder });
    const sql = fs.readFileSync(path.join(folder, "0012_category_spelling.sql"), "utf8");
    for (const stmt of sql.split("--> statement-breakpoint")) sqlite.exec(stmt);
    expect(rows(sqlite)).toEqual(after);
  });
});

describe("group currency migration", () => {
  it("AC1: existing groups become VND and every other row is unchanged", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mm-mig-"));
    fs.cpSync(folder, dir, { recursive: true });
    const jp = path.join(dir, "meta", "_journal.json");
    const j = JSON.parse(fs.readFileSync(jp, "utf8"));
    j.entries = j.entries.filter((e: { idx: number }) => e.idx <= 14);
    fs.writeFileSync(jp, JSON.stringify(j));

    const sqlite = new Database(":memory:");
    migrate(drizzle(sqlite), { migrationsFolder: dir });
    const now = "2026-11-20T03:00:00.000Z";
    const cat = (sqlite.prepare("select id from category where type = 'expense' limit 1").get() as { id: string }).id;
    sqlite.exec(`
      insert into groups (id, created_at, updated_at, name) values ('g1', '${now}', '${now}', 'Nhóm');
      insert into group_members (id, created_at, updated_at, group_id, name, is_me) values ('m1', '${now}', '${now}', 'g1', '', 1);
      insert into transactions (id, created_at, updated_at, type, amount, category_id, occurred_at, group_id, paid_by_member_id, split_mode)
        values ('t1', '${now}', '${now}', 'expense', 100000, '${cat}', '${now}', 'g1', 'm1', 'amount');
      insert into expense_shares (id, created_at, updated_at, transaction_id, member_id, amount) values ('s1', '${now}', '${now}', 't1', 'm1', 100000);
      insert into settlement_payments (id, created_at, updated_at, group_id, member_id, amount, direction, paid_at)
        values ('p1', '${now}', '${now}', 'g1', 'm1', 40000, 'pay_to_me', '${now}');
    `);
    const tables = (
      sqlite.prepare("select name from sqlite_master where type = 'table' and name not like 'sqlite_%'").all() as {
        name: string;
      }[]
    )
      .map((t) => t.name)
      .filter((n) => !n.startsWith("__drizzle"));
    const snapshot = () =>
      Object.fromEntries(tables.map((t) => [t, sqlite.prepare(`select * from "${t}" order by rowid`).all()]));
    const before = snapshot();

    migrate(drizzle(sqlite), { migrationsFolder: folder });
    const after = snapshot();
    expect(after).toEqual({
      ...before,
      groups: (before.groups as object[]).map((g) => ({ ...g, currency: "VND", exchange_rate: null })),
    });

    migrate(drizzle(sqlite), { migrationsFolder: folder });
    expect(snapshot()).toEqual(after);
  });

  it("adds a nullable groups.exchange_rate, NULL for existing groups (#876)", () => {
    const sqlite = new Database(":memory:");
    migrate(drizzle(sqlite), { migrationsFolder: folder });
    const col = (sqlite.pragma("table_info(groups)") as { name: string; type: string; notnull: number }[]).find(
      (c) => c.name === "exchange_rate",
    );
    expect(col).toMatchObject({ type: "INTEGER", notnull: 0 });
  });

  it("creates custom_currencies (#883)", () => {
    const sqlite = new Database(":memory:");
    migrate(drizzle(sqlite), { migrationsFolder: folder });
    const cols = (sqlite.prepare("pragma table_info(custom_currencies)").all() as { name: string }[]).map(
      (c) => c.name,
    );
    expect(cols).toEqual(
      expect.arrayContaining(["id", "created_at", "updated_at", "deleted_at", "owner_id", "code", "name", "decimals"]),
    );
  });
});
