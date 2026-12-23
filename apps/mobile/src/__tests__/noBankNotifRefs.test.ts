import { existsSync, readFileSync, readdirSync, statSync } from "fs";
import { join, resolve } from "path";

const root = resolve(__dirname, "../..");
const TERMS = [
  "bankNotifications",
  "notifAccess",
  "notif-access",
  "autoDetect",
  "NotificationInjector",
  "e2e-notif",
  "notification-listener",
];

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

describe("bank-notification detection is removed (#527)", () => {
  it("leaves no references in app/, src/ or .maestro/", () => {
    const self = __filename;
    const hits: string[] = [];
    for (const d of ["app", "src", ".maestro"]) {
      for (const f of walk(join(root, d))) {
        if (f === self || !/\.(tsx?|ya?ml|json)$/.test(f)) continue;
        const text = readFileSync(f, "utf8");
        for (const t of TERMS) if (text.includes(t)) hits.push(`${f}: ${t}`);
      }
    }
    expect(hits).toEqual([]);
  });

  it("has no notif-access route and the layout declares no such screen", () => {
    expect(existsSync(join(root, "app/notif-access.tsx"))).toBe(false);
  });
});
