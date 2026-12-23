/**
 * MoneyMates backup file format, version 1.
 *
 *   MAGIC "MMBK" (4 bytes) | headerLen u32 big-endian (4 bytes) | header JSON (UTF-8) | SHA-256 of the header bytes (32) | ciphertext + GCM tag
 *
 * The header is plain JSON, readable without the password:
 *   { formatVersion, appVersion, createdAt (ISO UTC), groupCount, expenseCount,
 *     kdf: { name: "pbkdf2-sha256", iterations, salt (base64) },
 *     cipher: { name: "aes-256-gcm", nonce (base64) },
 *     check (base64) }
 *
 * Key derivation: PBKDF2-HMAC-SHA256(password UTF-8, salt, iterations) gives 64 bytes. The first 32 are the
 * AES-256-GCM key, the last 32 are a check key. `check` is the first 16 bytes of HMAC-SHA256(checkKey,
 * "mm-backup-check"). A wrong `check` means wrong password. A right `check` with a failing tag means damage.
 * The header digest tells an edited header (damaged) from a wrong password. The whole header byte string is passed to AES-GCM as additional data, so editing it is detected.
 * The body is the snapshot as JSON (UTF-8), encrypted in one pass.
 */
export const MAGIC = "MMBK";
export const FORMAT_VERSION = 1;
export const KDF_ITERATIONS = 100_000;
export const SALT_BYTES = 16;
export const NONCE_BYTES = 12;
export const CHECK_BYTES = 16;
export const CHECK_LABEL = "mm-backup-check";

export interface BackupHeader {
  formatVersion: number;
  appVersion: string;
  createdAt: string;
  groupCount: number;
  expenseCount: number;
  kdf: { name: "pbkdf2-sha256"; iterations: number; salt: string };
  cipher: { name: "aes-256-gcm"; nonce: string };
  check: string;
}
