import fs from "node:fs";
import path from "node:path";

const APP_DIR = path.resolve(__dirname, "..");

function sources(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === "__tests__" ? [] : sources(p);
    return /\.tsx?$/.test(e.name) ? [p] : [];
  });
}

describe("screens hold no colour literals and no legacy colour imports", () => {
  const files = sources(APP_DIR);

  it("finds the screens", () => {
    expect(files.length).toBeGreaterThan(20);
  });

  it("has no hex or rgb(a) literal under app/**", () => {
    const hits: string[] = [];
    for (const f of files) {
      fs.readFileSync(f, "utf8")
        .split("\n")
        .forEach((line, i) => {
          if (/#[0-9a-fA-F]{3,8}\b/.test(line) || /\brgba?\(/.test(line))
            hits.push(`${path.relative(APP_DIR, f)}:${i + 1}`);
        });
    }
    expect(hits).toEqual([]);
  });

  it("does not import the legacy light-only colours", () => {
    const hits = files.filter((f) => {
      const imports = [...fs.readFileSync(f, "utf8").matchAll(/import \{([^}]*)\} from "@\/theme";/g)].map((m) => m[1]);
      return imports.some((names) =>
        /\b(colors|categoryTiles|tileColors|groupIconTiles|overlays|chartColors|memberColors)\b/.test(names),
      );
    });
    expect(hits.map((f) => path.relative(APP_DIR, f))).toEqual([]);
  });
});
