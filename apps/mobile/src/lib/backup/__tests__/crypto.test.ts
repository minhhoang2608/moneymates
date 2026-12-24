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
