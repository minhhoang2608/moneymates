import fs from "node:fs";
import path from "node:path";

const APP_DIR = path.resolve(__dirname, "..");
const COMPONENTS_DIR = path.resolve(__dirname, "../../src/components");

function sources(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === "__tests__" ? [] : sources(p);
    return /\.tsx?$/.test(e.name) ? [p] : [];
  });
}

/** Files that import a static palette of `src/theme.ts`, which never changes with the theme. */
function legacyImports(files: string[], root: string): string[] {
  const hits = files.filter((f) => {
    const imports = [
      ...fs.readFileSync(f, "utf8").matchAll(/import \{([^}]*)\} from "(?:@|\.\.(?:\/\.\.)*)\/theme";/g),
    ];
    return imports.some(([, names]) =>
      /\b(colors|categoryTiles|tileColors|groupIconTiles|overlays|chartColors|memberColors)\b/.test(names),
    );
  });
  return hits.map((f) => path.relative(root, f));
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
    expect(legacyImports(files, APP_DIR)).toEqual([]);
  });
});

describe("shared components read the active theme (#657)", () => {
  // The camera overlay stays dark in both themes, so its fixed colours are fine.
  const CAMERA = "scanner/ScanFrame.tsx";
  const files = sources(COMPONENTS_DIR);

  it("finds the components", () => {
    expect(files.length).toBeGreaterThan(50);
  });

  it("does not import the legacy light-only colours", () => {
    expect(legacyImports(files, COMPONENTS_DIR).filter((f) => f !== CAMERA)).toEqual([]);
  });
});
