import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(__dirname, "../..");

function pngSize(rel: string) {
  const buf = readFileSync(resolve(root, rel));
  expect(buf.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

describe("app config", () => {
  const { expo } = JSON.parse(readFileSync(resolve(root, "app.json"), "utf8"));

  it("AC4: icon is a 1024x1024 PNG", () => {
    expect(pngSize(expo.icon)).toEqual({ width: 1024, height: 1024 });
  });

  it("AC4: adaptive icon foreground is a 1024x1024 PNG on the primary colour", () => {
    expect(pngSize(expo.android.adaptiveIcon.foregroundImage)).toEqual({
      width: 1024,
      height: 1024,
    });
    expect(expo.android.adaptiveIcon.backgroundColor).toBe("#00836B");
  });

  it("AC1: adaptive background and splash use assets generated from icon.svg", () => {
    expect(pngSize(expo.android.adaptiveIcon.backgroundImage)).toEqual({ width: 1024, height: 1024 });
    const splash = expo.plugins.find((p: unknown) => Array.isArray(p) && p[0] === "expo-splash-screen");
    expect(splash).toBeDefined();
    const cfg = splash[1];
    expect(pngSize(cfg.image)).toEqual({ width: 1024, height: 1024 });
    expect(cfg.backgroundColor).toBe("#00836B");
    expect(cfg.dark.backgroundColor).toBe("#00836B");
    expect(pngSize(cfg.dark.image).width).toBe(1024);
    const script = readFileSync(resolve(root, "scripts/generate-icons.mjs"), "utf8");
    expect(script).toContain("docs/design/logo/icon.svg");
    for (const f of ["icon.png", "adaptive-icon.png", "splash-icon.png", "adaptive-icon-background.png"]) {
      expect(script).toContain(f);
    }
  });

  it("favicon exists and is a PNG", () => {
    expect(pngSize(expo.web.favicon).width).toBeGreaterThan(0);
  });

  it("package ids match the Maestro appId", () => {
    expect(expo.ios.bundleIdentifier).toBe("com.moneymates.app");
    expect(expo.android.package).toBe("com.moneymates.app");
  });
});
