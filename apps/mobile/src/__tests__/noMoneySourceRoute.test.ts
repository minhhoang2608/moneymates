import { existsSync, readdirSync, statSync } from "fs";
import { join, resolve } from "path";

const root = resolve(__dirname, "../..");

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

describe("money-source UI is removed (#525)", () => {
  it("has no route file for a money-source or sources screen", () => {
    const hits = walk(join(root, "app")).filter((f) => /money-source|sources/i.test(f.slice(root.length)));
    expect(hits).toEqual([]);
  });

  it("deleted the MoneySourceSection component", () => {
    expect(existsSync(join(root, "src/components/settings/MoneySourceSection.tsx"))).toBe(false);
  });
});
