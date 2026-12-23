import { validateBackupPassword } from "../password";

describe("validateBackupPassword", () => {
  it("rejects a short password", () => {
    expect(validateBackupPassword("abc", "abc")).toEqual({ ok: false, reason: "too_short" });
    expect(validateBackupPassword("1234567", "1234567")).toEqual({ ok: false, reason: "too_short" });
  });
  it("rejects different entries", () => {
    expect(validateBackupPassword("matkhau123", "matkhau124")).toEqual({ ok: false, reason: "mismatch" });
  });
  it("accepts a valid password", () => {
    expect(validateBackupPassword("matkhau123", "matkhau123")).toEqual({ ok: true });
    expect(validateBackupPassword("12345678", "12345678")).toEqual({ ok: true });
  });
  it("counts Vietnamese diacritics as one character", () => {
    expect(validateBackupPassword("mậtkhẩu1", "mậtkhẩu1")).toEqual({ ok: true });
  });
});
