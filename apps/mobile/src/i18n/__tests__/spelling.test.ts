import fs from "node:fs";
import path from "node:path";

import { vi } from "../vi";

const FORBIDDEN = /xóa|hủy|khóa|hóa đơn|sức khỏe/i;
const root = path.join(__dirname, "..", "..", "..");

function strings(value: unknown, out: string[] = []): string[] {
  if (typeof value === "string") out.push(value);
  else if (value && typeof value === "object") for (const v of Object.values(value)) strings(v, out);
  return out;
}

function files(dir: string, out: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === "__tests__" || e.name === "migrations" || e.name === "node_modules") continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) files(p, out);
    else if (/\.tsx?$/.test(e.name)) out.push(p);
  }
  return out;
}

describe("Vietnamese spelling (Xoá, Huỷ, Khoá, Hoá đơn, Sức khoẻ)", () => {
  it("has no old spelling in i18n strings", () => {
    for (const s of strings(vi)) expect(s.normalize("NFC")).not.toMatch(FORBIDDEN);
  });

  it("has no old spelling in src/ and app/ sources or app.json", () => {
    const all = [...files(path.join(root, "src")), ...files(path.join(root, "app")), path.join(root, "app.json")];
    for (const f of all) {
      const text = fs.readFileSync(f, "utf8").normalize("NFC");
      expect({ f, hit: text.match(FORBIDDEN)?.[0] }).toEqual({ f, hit: undefined });
    }
  });

  it("uses the unified button labels", () => {
    expect(vi.categories.delete).toBe("Xoá");
    expect(vi.categories.cancel).toBe("Huỷ");
    expect(vi.appLock.retry).toContain("khoá");
  });
});
