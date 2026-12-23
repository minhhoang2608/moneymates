import { readdirSync, readFileSync, statSync } from "fs";
import { join } from "path";

const roots = [join(__dirname, "..", "..", "..", "..", "app", "onboarding"), join(__dirname, "..")];

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return name === "__tests__" ? [] : files(p);
    return /\.tsx?$/.test(name) ? [p] : [];
  });
}

describe("onboarding uses theme tokens only", () => {
  const all = roots.flatMap(files);

  it("finds the onboarding files", () => {
    expect(all.length).toBeGreaterThanOrEqual(7);
  });

  it.each(all)("%s has no hard-coded colour or static colors import", (file) => {
    const src = readFileSync(file, "utf8");
    expect(src).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i);
    expect(src).not.toMatch(/import\s*\{[^}]*\bcolors\b[^}]*\}\s*from\s*"@\/theme"/);
  });
});
