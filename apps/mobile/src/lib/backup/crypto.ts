import { gcm } from "@noble/ciphers/aes";
import { hmac } from "@noble/hashes/hmac";
import { pbkdf2Async } from "@noble/hashes/pbkdf2";
import { sha256 } from "@noble/hashes/sha256";
import { getRandomBytes } from "expo-crypto";
import { CHECK_BYTES, CHECK_LABEL } from "./format";

export type RandomBytes = (n: number) => Uint8Array;
export const defaultRandomBytes: RandomBytes = (n) => getRandomBytes(n);

const enc = new TextEncoder();

export interface DerivedKeys {
  key: Uint8Array;
  check: Uint8Array;
}

/** PBKDF2 yields the AES key and a check value. Async ticks keep the JS thread responsive. */
export async function deriveKeys(password: string, salt: Uint8Array, iterations: number): Promise<DerivedKeys> {
  const pw = enc.encode(password.normalize("NFC"));
  try {
    const out = await pbkdf2Async(sha256, pw, salt, { c: iterations, dkLen: 64, asyncTick: 10 });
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
