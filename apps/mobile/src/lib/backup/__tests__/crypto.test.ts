import { pbkdf2 } from "@noble/hashes/pbkdf2";
import { sha256 } from "@noble/hashes/sha256";

import { deriveKeys, pbkdf2Chunked } from "../crypto";

const enc = new TextEncoder();
const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
const noYield = () => Promise.resolve();

describe("pbkdf2Chunked", () => {
  it("matches the PBKDF2-HMAC-SHA256 known vector (c=4096)", async () => {
    const out = await pbkdf2Chunked(enc.encode("password"), enc.encode("salt"), 4096, 32, noYield);
    expect(hex(out)).toBe("c5e478d59288c841aa530db6845c4c8d962893a001ce4e11a4963873aa98134a");
  });

  it.each([1, 2, 255, 256, 257, 1000, 100000])("equals noble's sync pbkdf2 for %i iterations (dkLen 64)", async (c) => {
    const pw = enc.encode("mật khẩu 🔒");
    const salt = Uint8Array.from({ length: 16 }, (_, i) => i * 7);
    const expected = pbkdf2(sha256, pw, salt, { c, dkLen: 64 });
    const out = await pbkdf2Chunked(pw, salt, c, 64);
    expect(hex(out)).toBe(hex(expected));
  });

  it("yields to the event loop while deriving 100k iterations", async () => {
    let now = 0;
    const spy = jest.spyOn(Date, "now").mockImplementation(() => (now += 5));
    const yieldFn = jest.fn(() => Promise.resolve());
    await pbkdf2Chunked(enc.encode("pw"), enc.encode("salt"), 100000, 64, yieldFn);
    spy.mockRestore();
    expect(yieldFn.mock.calls.length).toBeGreaterThan(10);
  });

  it("deriveKeys uses real timers to yield (a macrotask)", async () => {
    const t = jest.spyOn(globalThis, "setTimeout");
    let now = 0;
    const d = jest.spyOn(Date, "now").mockImplementation(() => (now += 5));
    await deriveKeys("matkhau123", new Uint8Array(16), 5000);
    d.mockRestore();
    expect(t).toHaveBeenCalled();
    t.mockRestore();
  });
});

describe("native PBKDF2", () => {
  const nodeCrypto = require("node:crypto") as typeof import("node:crypto");
  const b64 = (b: Uint8Array) => Buffer.from(b).toString("base64");
  const mod = require("../../../../modules/backup-crypto") as typeof import("../../../../modules/backup-crypto");
  const crypto = require("../crypto") as typeof import("../crypto");
  const fake = () =>
    jest.fn(async (p: string, s: string, c: number, n: number) =>
      nodeCrypto.pbkdf2Sync(Buffer.from(p, "base64"), Buffer.from(s, "base64"), c, n, "sha256").toString("base64"),
    );
  const salt = Uint8Array.from({ length: 16 }, (_, i) => i + 1);

  afterEach(() => {
    jest.restoreAllMocks();
    crypto.resetNativeKdfCheck();
  });

  it("uses the native module with 100000 iterations and matches the JS result", async () => {
    const native = fake();
    jest.spyOn(mod, "loadBackupCrypto").mockReturnValue({ pbkdf2Sha256: native });
    const viaNative = await crypto.deriveKeys("mật khẩu 🔒", salt, 100000);
    expect(native).toHaveBeenCalledWith(expect.any(String), b64(salt), 100000, 64);
    jest.spyOn(mod, "loadBackupCrypto").mockReturnValue(null);
    const viaJs = await crypto.deriveKeys("mật khẩu 🔒", salt, 100000);
    expect(hex(viaNative.key)).toBe(hex(viaJs.key));
    expect(hex(viaNative.check)).toBe(hex(viaJs.check));
  });

  it("falls back to JS when the self-check fails", async () => {
    const native = jest.fn(async () => b64(new Uint8Array(64)));
    jest.spyOn(mod, "loadBackupCrypto").mockReturnValue({ pbkdf2Sha256: native });
    const a = await crypto.deriveKeys("pw", salt, 1000);
    jest.spyOn(mod, "loadBackupCrypto").mockReturnValue(null);
    const b = await crypto.deriveKeys("pw", salt, 1000);
    expect(hex(a.key)).toBe(hex(b.key));
  });

  it("falls back to JS when the native call throws", async () => {
    const native = jest.fn(async () => {
      throw new Error("boom");
    });
    jest.spyOn(mod, "loadBackupCrypto").mockReturnValue({ pbkdf2Sha256: native });
    const a = await crypto.deriveKeys("pw", salt, 1000);
    jest.spyOn(mod, "loadBackupCrypto").mockReturnValue(null);
    expect(hex(a.key)).toBe(hex((await crypto.deriveKeys("pw", salt, 1000)).key));
  });

  it("a backup built through native opens through the JS path", async () => {
    const { buildBackup, readBackup } = require("../index") as typeof import("../index");
    const snapshot = require("../__fixtures__/snapshot").makeSnapshot();
    jest.spyOn(mod, "loadBackupCrypto").mockReturnValue({ pbkdf2Sha256: fake() });
    const file = await buildBackup(snapshot, "matkhau", new Date(0), { iterations: 2000 });
    crypto.resetNativeKdfCheck();
    jest.spyOn(mod, "loadBackupCrypto").mockReturnValue(null);
    const res = await readBackup(file, "matkhau");
    expect(res.ok).toBe(true);
  });
});
