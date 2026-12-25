import { gcm } from "@noble/ciphers/aes";
import { hmac } from "@noble/hashes/hmac";
import { sha256 } from "@noble/hashes/sha256";
import { getRandomBytes } from "expo-crypto";
import { loadBackupCrypto } from "../../../modules/backup-crypto";
import { CHECK_BYTES, CHECK_LABEL } from "./format";

export type RandomBytes = (n: number) => Uint8Array;
export const defaultRandomBytes: RandomBytes = (n) => getRandomBytes(n);

const enc = new TextEncoder();

export interface DerivedKeys {
  key: Uint8Array;
  check: Uint8Array;
}

/** Lets the UI thread paint and handle touches: a macrotask, unlike the microtask tick in noble's pbkdf2Async. */
export const yieldToEventLoop = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

/** Work budget between two yields, in ms. */
const SLICE_MS = 8;
/** The clock is read every this many iterations. */
const CLOCK_EVERY = 256;

/**
 * PBKDF2-HMAC-SHA256 (RFC 8018) with the same output as noble's `pbkdf2`, but it yields to the event loop
 * every ~8 ms so the JS thread is never blocked for the whole derivation.
 */
export async function pbkdf2Chunked(
  password: Uint8Array,
  salt: Uint8Array,
  iterations: number,
  dkLen: number,
  yieldFn: () => Promise<void> = yieldToEventLoop,
): Promise<Uint8Array> {
  if (iterations < 1) throw new Error("iterations should be >= 1");
  const prf = hmac.create(sha256, password);
  const prfSalt = prf._cloneInto().update(salt);
  const out = new Uint8Array(dkLen);
  const u = new Uint8Array(prf.outputLen);
  const counter = new Uint8Array(4);
  const view = new DataView(counter.buffer);
  let work: ReturnType<typeof prf._cloneInto> | undefined;
  let sliceStart = Date.now();
  try {
    for (let block = 1, pos = 0; pos < dkLen; block++, pos += prf.outputLen) {
      const ti = out.subarray(pos, pos + prf.outputLen);
      view.setInt32(0, block, false);
      (work = prfSalt._cloneInto(work)).update(counter).digestInto(u);
      ti.set(u.subarray(0, ti.length));
      for (let i = 1; i < iterations; i++) {
        prf._cloneInto(work).update(u).digestInto(u);
        for (let j = 0; j < ti.length; j++) ti[j]! ^= u[j]!;
        if (i % CLOCK_EVERY === 0 && Date.now() - sliceStart >= SLICE_MS) {
          await yieldFn();
          sliceStart = Date.now();
        }
      }
    }
    return out;
  } finally {
    prf.destroy();
    prfSalt.destroy();
    work?.destroy();
    u.fill(0);
  }
}

// RFC 7914 §11 vector: PBKDF2-HMAC-SHA256("passwd", "salt", c=1, dkLen=64).
const SELF_CHECK_PREFIX = "55ac046e56e3089fec1691c22544b605f94185216dde0465e68b9d57c20dacbc";

/** null = not checked yet. The native result is trusted only after it reproduces the known vector. */
let nativeOk: boolean | null = null;

/** Test hook: forget the cached self-check result. */
export const resetNativeKdfCheck = () => {
  nativeOk = null;
};

const hexOf = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");

/** PBKDF2 off the JS thread through the native module. Returns null when it is unavailable or fails its self-check. */
async function pbkdf2Native(
  password: Uint8Array,
  salt: Uint8Array,
  iterations: number,
  dkLen: number,
): Promise<Uint8Array | null> {
  if (nativeOk === false) return null;
  const native = loadBackupCrypto();
  if (!native) return null;
  try {
    if (nativeOk === null) {
      const probe = fromBase64(
        await native.pbkdf2Sha256(toBase64(enc.encode("passwd")), toBase64(enc.encode("salt")), 1, 64),
      );
      nativeOk = hexOf(probe).startsWith(SELF_CHECK_PREFIX);
      if (!nativeOk) return null;
    }
    const out = fromBase64(await native.pbkdf2Sha256(toBase64(password), toBase64(salt), iterations, dkLen));
    return out.length === dkLen ? out : null;
  } catch {
    nativeOk = false;
    return null;
  }
}

/** PBKDF2 yields the AES key and a check value. It yields to the event loop while it works. */
export async function deriveKeys(password: string, salt: Uint8Array, iterations: number): Promise<DerivedKeys> {
  const pw = enc.encode(password.normalize("NFC"));
  try {
    const out = (await pbkdf2Native(pw, salt, iterations, 64)) ?? (await pbkdf2Chunked(pw, salt, iterations, 64));
    const key = out.slice(0, 32);
    const checkKey = out.slice(32);
    const check = hmac(sha256, checkKey, enc.encode(CHECK_LABEL)).slice(0, CHECK_BYTES);
    out.fill(0);
    checkKey.fill(0);
    return { key, check };
  } finally {
    pw.fill(0);
  }
}

export const encrypt = (key: Uint8Array, nonce: Uint8Array, aad: Uint8Array, data: Uint8Array) =>
  gcm(key, nonce, aad).encrypt(data);

export const decrypt = (key: Uint8Array, nonce: Uint8Array, aad: Uint8Array, data: Uint8Array) =>
  gcm(key, nonce, aad).decrypt(data);

/** null = not checked yet. The native AES-GCM is trusted only after it agrees with noble on a fixed case. */
let nativeGcmOk: boolean | null = null;

/** Test hook: forget the cached self-check result. */
export const resetNativeGcmCheck = () => {
  nativeGcmOk = null;
};

type Native = Required<NonNullable<ReturnType<typeof loadBackupCrypto>>>;

async function gcmNative(): Promise<Native | null> {
  if (nativeGcmOk === false) return null;
  const native = loadBackupCrypto();
  if (!native?.aesGcmDecryptUtf8 || !native.aesGcmEncryptUtf8) return null;
  if (nativeGcmOk === null) {
    try {
      const key = Uint8Array.from({ length: 32 }, (_, i) => i);
      const nonce = Uint8Array.from({ length: 12 }, (_, i) => 100 + i);
      const aad = enc.encode("aad");
      const text = "Khôi phục 🔒";
      const expected = gcm(key, nonce, aad).encrypt(enc.encode(text));
      const sealed = await native.aesGcmEncryptUtf8(key, nonce, aad, text);
      const opened = await native.aesGcmDecryptUtf8(key, nonce, aad, expected);
      nativeGcmOk = equalBytes(new Uint8Array(sealed), expected) && opened === text;
    } catch {
      nativeGcmOk = false;
    }
    if (!nativeGcmOk) return null;
  }
  return native as Native;
}

/**
 * Decrypts and decodes UTF-8 (strict). Native on Android, so neither the AES pass nor the 15 MB decode runs on the
 * JS thread. Throws when the tag or the text is bad.
 */
export async function decryptToText(
  key: Uint8Array,
  nonce: Uint8Array,
  aad: Uint8Array,
  data: Uint8Array,
): Promise<string> {
  const native = await gcmNative();
  if (native) {
    try {
      return await native.aesGcmDecryptUtf8(key, nonce, aad, data);
    } catch (e) {
      if ((e as { code?: string } | null)?.code === "bad_tag") throw e;
      // Any other native failure: the JS path decides (it throws for real damage).
    }
  }
  return new TextDecoder("utf-8", { fatal: true }).decode(decrypt(key, nonce, aad, data));
}

/** UTF-8 encode + encrypt. Native on Android, noble elsewhere. */
export async function encryptText(
  key: Uint8Array,
  nonce: Uint8Array,
  aad: Uint8Array,
  text: string,
): Promise<Uint8Array> {
  const native = await gcmNative();
  if (native) {
    try {
      return new Uint8Array(await native.aesGcmEncryptUtf8(key, nonce, aad, text));
    } catch {
      // fall through to JS
    }
  }
  return encrypt(key, nonce, aad, enc.encode(text));
}

export function equalBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i]! ^ b[i]!;
  return diff === 0;
}

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

// Hermes has no Buffer, so base64 is done by hand.
export function toBase64(b: Uint8Array): string {
  let out = "";
  for (let i = 0; i < b.length; i += 3) {
    const n = (b[i]! << 16) | ((b[i + 1] ?? 0) << 8) | (b[i + 2] ?? 0);
    out += B64[(n >> 18) & 63]! + B64[(n >> 12) & 63]!;
    out += i + 1 < b.length ? B64[(n >> 6) & 63]! : "=";
    out += i + 2 < b.length ? B64[n & 63]! : "=";
  }
  return out;
}

export function fromBase64(s: string): Uint8Array {
  if (s.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(s)) throw new Error("bad base64");
  const pad = s.endsWith("==") ? 2 : s.endsWith("=") ? 1 : 0;
  const out = new Uint8Array((s.length / 4) * 3 - pad);
  let o = 0;
  for (let i = 0; i < s.length; i += 4) {
    let n = 0;
    for (let j = 0; j < 4; j++) n = (n << 6) | (s[i + j] === "=" ? 0 : B64.indexOf(s[i + j]!));
    if (o < out.length) out[o++] = (n >> 16) & 255;
    if (o < out.length) out[o++] = (n >> 8) & 255;
    if (o < out.length) out[o++] = n & 255;
  }
  return out;
}
