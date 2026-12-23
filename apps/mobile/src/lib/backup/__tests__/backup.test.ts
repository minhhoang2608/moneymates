import { buildBackup, readBackup, readBackupHeader } from "..";
import * as backupModule from "..";
import { makeSnapshot } from "../__fixtures__/snapshot";

const PW = "matkhau123";
const now = new Date("2026-03-04T05:06:07.000Z");
const opts = { iterations: 1000, appVersion: "1.1.0" };
const te = new TextEncoder();

describe("round trip", () => {
  it("returns an identical snapshot and a readable header", async () => {
    const snap = makeSnapshot();
    const bytes = await buildBackup(snap, PW, now, opts);
    const header = readBackupHeader(bytes);
    expect(header).toMatchObject({
      groupCount: 2,
      expenseCount: 10,
      createdAt: now.toISOString(),
      appVersion: "1.1.0",
    });
    const res = await readBackup(bytes, PW);
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.snapshot).toEqual(snap);
  });
  it("uses a fresh salt and nonce each time", async () => {
    const a = readBackupHeader(await buildBackup(makeSnapshot(), PW, now, opts))!;
    const b = readBackupHeader(await buildBackup(makeSnapshot(), PW, now, opts))!;
    expect(a.kdf.salt).not.toBe(b.kdf.salt);
    expect(a.cipher.nonce).not.toBe(b.cipher.nonce);
  });
  it("handles 5,000 expenses", async () => {
    const snap = makeSnapshot(5000);
    const res = await readBackup(await buildBackup(snap, PW, now, opts), PW);
    expect(res.ok && res.header.expenseCount).toBe(5000);
  });
});

describe("errors", () => {
  let bytes: Uint8Array;
  beforeAll(async () => {
    bytes = await buildBackup(makeSnapshot(), PW, now, opts);
  });
  const expectError = (res: Awaited<ReturnType<typeof readBackup>>, error: string) => {
    expect(res).toEqual({ ok: false, error });
  };
  it("wrong password", async () => expectError(await readBackup(bytes, "sai-mat-khau"), "wrong_password"));
  it("truncated", async () => {
    for (const n of [10, Math.floor(bytes.length / 2), bytes.length - 1]) {
      expectError(await readBackup(bytes.slice(0, n), PW), "damaged");
    }
  });
  it("flipped body byte", async () => {
    const b = bytes.slice();
    b[b.length - 20]! ^= 1;
    expectError(await readBackup(b, PW), "damaged");
  });
  it("flipped header byte", async () => {
    const len = new DataView(bytes.buffer).getUint32(4, false);
    for (let i = 8; i < 8 + len; i += 7) {
      const b = bytes.slice();
      b[i]! ^= 1;
      expectError(await readBackup(b, PW), "damaged");
    }
  });
  it("garbage or empty", async () => {
    expectError(await readBackup(new Uint8Array(0), PW), "damaged");
    expectError(await readBackup(te.encode("not a backup file at all"), PW), "damaged");
  });
  it("newer format version", async () => {
    const len = new DataView(bytes.buffer).getUint32(4, false);
    const header = JSON.parse(new TextDecoder().decode(bytes.slice(8, 8 + len)));
    header.formatVersion = 2;
    const hb = te.encode(JSON.stringify(header));
    const { sha256 } = require("@noble/hashes/sha256");
    const out = new Uint8Array(8 + hb.length + 32 + (bytes.length - 8 - len - 32));
    out.set(bytes.slice(0, 4));
    new DataView(out.buffer).setUint32(4, hb.length, false);
    out.set(hb, 8);
    out.set(sha256(hb), 8 + hb.length);
    out.set(bytes.slice(8 + len + 32), 8 + hb.length + 32);
    expectError(await readBackup(out, PW), "newer_version");
  });
});

describe("password hygiene", () => {
  it("never logs the password and keeps no state", async () => {
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((m) =>
      jest.spyOn(console, m).mockImplementation(),
    );
    const bytes = await buildBackup(makeSnapshot(), "bí-mật-12345", now, opts);
    await readBackup(bytes, "bí-mật-12345");
    await readBackup(bytes, "sai-mat-khau");
    await readBackup(bytes.slice(0, 20), "bí-mật-12345");
    for (const s of spies) {
      expect(JSON.stringify(s.mock.calls)).not.toContain("bí-mật");
      s.mockRestore();
    }
    expect(JSON.stringify(Object.values(backupModule).filter((v) => typeof v !== "function"))).not.toContain("bí-mật");
  });
});
