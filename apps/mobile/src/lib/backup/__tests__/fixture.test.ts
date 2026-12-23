import { readFileSync } from "node:fs";
import { join } from "node:path";
import { readBackup } from "..";

/**
 * The committed v1 file must keep reading after later changes. It was made once with
 * buildBackup(makeSnapshot(), "matkhau123", new Date("2026-03-04T05:06:07.000Z"), { iterations: 1000,
 * appVersion: "1.1.0" }) and fixed bytes (not shipped).
 */
describe("version-1 fixture", () => {
  it("reads with its password", async () => {
    const dir = join(__dirname, "fixtures");
    const bytes = new Uint8Array(readFileSync(join(dir, "backup-v1.mmbk")));
    const expected = JSON.parse(readFileSync(join(dir, "backup-v1.expected.json"), "utf8"));
    const res = await readBackup(bytes, "matkhau123");
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.snapshot).toEqual(expected);
      expect(res.header.formatVersion).toBe(1);
    }
  });
});
