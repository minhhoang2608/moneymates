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

  describe("native AES-GCM", () => {
    const aes = () => {
      const run = (mode: "enc" | "dec") => (key: Uint8Array, nonce: Uint8Array, aad: Uint8Array, data: any) => {
        if (mode === "enc") {
          const c = nodeCrypto.createCipheriv("aes-256-gcm", key, nonce);
          c.setAAD(aad);
          const ct = Buffer.concat([c.update(data, "utf8"), c.final()]);
          return Promise.resolve(new Uint8Array(Buffer.concat([ct, c.getAuthTag()])));
        }
        const d = nodeCrypto.createDecipheriv("aes-256-gcm", key, nonce);
        d.setAAD(aad);
        d.setAuthTag(Buffer.from(data.subarray(data.length - 16)));
        try {
          return Promise.resolve(
            Buffer.concat([d.update(data.subarray(0, data.length - 16)), d.final()]).toString("utf8"),
          );
        } catch {
          return Promise.reject(Object.assign(new Error("tag"), { code: "bad_tag" }));
        }
      };
      return {
        pbkdf2Sha256: fake(),
        aesGcmEncryptUtf8: jest.fn(run("enc") as any),
        aesGcmDecryptUtf8: jest.fn(run("dec") as any),
      };
    };
    const key = new Uint8Array(32).fill(5);
    const nonce = new Uint8Array(12).fill(9);
    const aad = enc.encode("hdr");
    const text = JSON.stringify({ ghi_chú: "Bữa tối 🍜" });

    afterEach(() => crypto.resetNativeGcmCheck());

    it("uses native after the self-check and interoperates with noble both ways", async () => {
      const native = aes();
      jest.spyOn(mod, "loadBackupCrypto").mockReturnValue(native as any);
      const sealed = await crypto.encryptText(key, nonce, aad, text);
      expect(native.aesGcmEncryptUtf8).toHaveBeenCalled();
      expect(await crypto.decryptToText(key, nonce, aad, crypto.encrypt(key, nonce, aad, enc.encode(text)))).toBe(text);
      expect(new TextDecoder().decode(crypto.decrypt(key, nonce, aad, sealed))).toBe(text);
      expect(native.aesGcmDecryptUtf8).toHaveBeenCalled();
    });

    it("falls back to noble when the module is missing, old, or fails the self-check", async () => {
      const sealed = crypto.encrypt(key, nonce, aad, enc.encode(text));
      jest.spyOn(mod, "loadBackupCrypto").mockReturnValue(null);
      expect(await crypto.decryptToText(key, nonce, aad, sealed)).toBe(text);
      jest.spyOn(mod, "loadBackupCrypto").mockReturnValue({ pbkdf2Sha256: fake() });
      expect(await crypto.decryptToText(key, nonce, aad, sealed)).toBe(text);
      const bad = aes();
      bad.aesGcmDecryptUtf8.mockResolvedValue("wrong" as never);
      jest.spyOn(mod, "loadBackupCrypto").mockReturnValue(bad as any);
      expect(await crypto.decryptToText(key, nonce, aad, sealed)).toBe(text);
      expect(await crypto.encryptText(key, nonce, aad, text)).toEqual(sealed);
    });

    it("falls back when native throws on the real call", async () => {
      const native = aes();
      jest.spyOn(mod, "loadBackupCrypto").mockReturnValue(native as any);
      await crypto.encryptText(key, nonce, aad, "warm");
      native.aesGcmEncryptUtf8.mockRejectedValue(new Error("boom") as never);
      const out = await crypto.encryptText(key, nonce, aad, text);
      expect(new TextDecoder().decode(crypto.decrypt(key, nonce, aad, out))).toBe(text);
    });

    it("a bad tag rejects and readBackup reports damaged", async () => {
      const { buildBackup, readBackup } = require("../index") as typeof import("../index");
      const snapshot = require("../__fixtures__/snapshot").makeSnapshot();
      jest.spyOn(mod, "loadBackupCrypto").mockReturnValue(aes() as any);
      const file = await buildBackup(snapshot, "matkhau", new Date(0), { iterations: 1000 });
      expect((await readBackup(file, "matkhau")).ok).toBe(true);
      const broken = file.slice();
      broken[broken.length - 3]! ^= 1;
      expect(await readBackup(broken, "matkhau")).toEqual({ ok: false, error: "damaged" });
    });
  });
});
