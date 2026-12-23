import { sha256 } from "@noble/hashes/sha256";
import {
  decrypt,
  defaultRandomBytes,
  deriveKeys,
  encrypt,
  equalBytes,
  fromBase64,
  toBase64,
  type RandomBytes,
} from "./crypto";
import { FORMAT_VERSION, KDF_ITERATIONS, MAGIC, NONCE_BYTES, SALT_BYTES, type BackupHeader } from "./format";
import { countSnapshot, type BackupSnapshot } from "./snapshot";
import { upgradeSnapshot } from "./upgrade";

export { FORMAT_VERSION, type BackupHeader } from "./format";
export { validateBackupPassword, MIN_PASSWORD_LENGTH, type PasswordCheck } from "./password";
export { countSnapshot, BACKUP_TABLES, type BackupSnapshot, type BackupRow } from "./snapshot";
export { upgradeSnapshot } from "./upgrade";

export type BackupError = "wrong_password" | "damaged" | "newer_version";
export type ReadBackupResult =
  { ok: true; header: BackupHeader; snapshot: BackupSnapshot } | { ok: false; error: BackupError };

export interface BuildOptions {
  appVersion?: string;
  randomBytes?: RandomBytes;
  iterations?: number;
}

const te = new TextEncoder();
const td = new TextDecoder("utf-8", { fatal: true });
const PREFIX = MAGIC.length + 4;
const DIGEST = 32;

export async function buildBackup(
  snapshot: BackupSnapshot,
  password: string,
  now: Date,
  opts: BuildOptions = {},
): Promise<Uint8Array> {
  const random = opts.randomBytes ?? defaultRandomBytes;
  const iterations = opts.iterations ?? KDF_ITERATIONS;
  const salt = random(SALT_BYTES);
  const nonce = random(NONCE_BYTES);
  const { key, check } = await deriveKeys(password, salt, iterations);
  const header: BackupHeader = {
    formatVersion: FORMAT_VERSION,
    appVersion: opts.appVersion ?? "0.0.0",
    createdAt: now.toISOString(),
    ...countSnapshot(snapshot),
    kdf: { name: "pbkdf2-sha256", iterations, salt: toBase64(salt) },
    cipher: { name: "aes-256-gcm", nonce: toBase64(nonce) },
    check: toBase64(check),
  };
  const headerBytes = te.encode(JSON.stringify(header));
  const body = encrypt(key, nonce, headerBytes, te.encode(JSON.stringify(snapshot)));
  key.fill(0);
  const out = new Uint8Array(PREFIX + headerBytes.length + DIGEST + body.length);
  out.set(te.encode(MAGIC), 0);
  new DataView(out.buffer).setUint32(MAGIC.length, headerBytes.length, false);
  out.set(headerBytes, PREFIX);
  out.set(sha256(headerBytes), PREFIX + headerBytes.length);
  out.set(body, PREFIX + headerBytes.length + DIGEST);
  return out;
}

function isHeader(h: any): h is BackupHeader {
  return (
    h &&
    typeof h === "object" &&
    Number.isInteger(h.formatVersion) &&
    typeof h.appVersion === "string" &&
    typeof h.createdAt === "string" &&
    Number.isInteger(h.groupCount) &&
    Number.isInteger(h.expenseCount) &&
    h.kdf?.name === "pbkdf2-sha256" &&
    Number.isInteger(h.kdf.iterations) &&
    h.kdf.iterations > 0 &&
    typeof h.kdf.salt === "string" &&
    h.cipher?.name === "aes-256-gcm" &&
    typeof h.cipher.nonce === "string" &&
    typeof h.check === "string"
  );
}

interface Parsed {
  header: BackupHeader;
  headerBytes: Uint8Array;
  body: Uint8Array;
}

function parse(bytes: Uint8Array): Parsed | null {
  try {
    if (bytes.length < PREFIX) return null;
    if (td.decode(bytes.subarray(0, MAGIC.length)) !== MAGIC) return null;
    const len = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(MAGIC.length, false);
    if (len === 0 || PREFIX + len + DIGEST > bytes.length) return null;
    const headerBytes = bytes.subarray(PREFIX, PREFIX + len);
    if (!equalBytes(sha256(headerBytes), bytes.subarray(PREFIX + len, PREFIX + len + DIGEST))) return null;
    const header = JSON.parse(td.decode(headerBytes));
    if (!isHeader(header)) return null;
    return { header, headerBytes, body: bytes.subarray(PREFIX + len + DIGEST) };
  } catch {
    return null;
  }
}

/** Reads the header without the password, for the restore confirmation. Null when the file is not a backup. */
export function readBackupHeader(bytes: Uint8Array): BackupHeader | null {
  return parse(bytes)?.header ?? null;
}

export async function readBackup(bytes: Uint8Array, password: string): Promise<ReadBackupResult> {
  const parsed = parse(bytes);
  if (!parsed) return { ok: false, error: "damaged" };
  const { header, headerBytes, body } = parsed;
  if (header.formatVersion > FORMAT_VERSION) return { ok: false, error: "newer_version" };
  if (header.formatVersion < 1) return { ok: false, error: "damaged" };
  let salt: Uint8Array, nonce: Uint8Array, expectedCheck: Uint8Array;
  try {
    salt = fromBase64(header.kdf.salt);
    nonce = fromBase64(header.cipher.nonce);
    expectedCheck = fromBase64(header.check);
  } catch {
    return { ok: false, error: "damaged" };
  }
  if (nonce.length !== NONCE_BYTES || salt.length === 0) return { ok: false, error: "damaged" };
  const { key, check } = await deriveKeys(password, salt, header.kdf.iterations);
  try {
    if (!equalBytes(check, expectedCheck)) return { ok: false, error: "wrong_password" };
    let plain: Uint8Array;
    try {
      plain = decrypt(key, nonce, headerBytes, body);
    } catch {
      return { ok: false, error: "damaged" };
    }
    let snapshot: BackupSnapshot;
    try {
      snapshot = upgradeSnapshot(JSON.parse(td.decode(plain)), header.formatVersion);
    } catch {
      return { ok: false, error: "damaged" };
    }
    if (!snapshot || typeof snapshot !== "object" || typeof snapshot.tables !== "object" || snapshot.tables === null) {
      return { ok: false, error: "damaged" };
    }
    const counts = countSnapshot(snapshot);
    if (counts.groupCount !== header.groupCount || counts.expenseCount !== header.expenseCount) {
      return { ok: false, error: "damaged" };
    }
    return { ok: true, header, snapshot };
  } finally {
    key.fill(0);
  }
}
