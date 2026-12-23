export const MIN_PASSWORD_LENGTH = 8;

export type PasswordCheck = { ok: true } | { ok: false; reason: "too_short" | "mismatch" };

/** At least 8 characters (counted as code points, so Vietnamese diacritics count once) and both entries equal. */
export function validateBackupPassword(password: string, confirm: string): PasswordCheck {
  if ([...password].length < MIN_PASSWORD_LENGTH) return { ok: false, reason: "too_short" };
  if (password !== confirm) return { ok: false, reason: "mismatch" };
  return { ok: true };
}
