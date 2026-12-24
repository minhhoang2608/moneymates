import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(__dirname, "../..");
const pkg = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));
const patchFile = resolve(root, "patches/expo-share-intent+9.0.0.patch");

describe("expo-share-intent patch (unreadable shared image must not crash the app)", () => {
  it("npm ci applies the patch through postinstall, with pinned versions", () => {
    expect(pkg.scripts.postinstall).toBe("patch-package");
    expect(pkg.devDependencies["patch-package"]).toMatch(/^\d+\.\d+\.\d+$/);
    expect(pkg.dependencies["expo-share-intent"]).toBe("9.0.0");
  });

  it("the patch exists, targets the pinned version and guards the cursor", () => {
    expect(existsSync(patchFile)).toBe(true);
    const added = readFileSync(patchFile, "utf8")
      .split("\n")
      .filter((l) => l.startsWith("+"))
      .join("\n");
    expect(added).toContain("moveToFirst()");
    expect(added).toContain("getColumnIndex(column)");
    expect(added).toMatch(/index < 0\) return null/);
    expect(added).toContain("SecurityException");
    expect(added).toContain("resolver.getType(uri) ?: return null");
    expect(added).toContain("file-unreadable");
    expect(added).not.toMatch(/query\([^)]*\)!!/);
  });

  it("onNewIntent and getShareIntent go through the guarded handleShareIntent", () => {
    const patch = readFileSync(patchFile, "utf8");
    expect(patch).toMatch(/\+\s+handleShareIntentUnsafe\(intent\)/);
    expect(patch).toMatch(/\+\s+} catch \(e: Exception\) \{\n\+\s+android\.util\.Log\.w/);
  });
});
