import fs from "node:fs";
import path from "node:path";

const root = path.join(__dirname, "..", "..", ".maestro");
const steps = (flow: string): string[] =>
  fs
    .readFileSync(path.join(root, flow), "utf8")
    .split("\n---\n")[1]
    .split(/^(?=- )/m);

const scrollTarget = (s: string): string | null => {
  if (!s.startsWith("- scrollUntilVisible")) return null;
  const m = /element:\s*(?:\n\s+id:\s*)?"([^"]+)"/.exec(s);
  return m ? m[1] : null;
};
const target = (s: string): string | null => {
  if (s.startsWith("- scrollUntilVisible")) return null;
  const m = /^- (?:assertVisible|tapOn|extendedWaitUntil):\s*"([^"]+)"/.exec(s);
  if (m) return m[1];
  const id = /id:\s*"([^"]+)"/.exec(s);
  return id ? id[1] : null;
};

const NEEDS_SCROLL =
  /^(Bình trả Tôi|Tôi trả An|Đã trả|1 USD =|\d+,\d+ USD|qr-\.\*|mark-paid-|undo-paid-|group-rate-input|summary-add-rate)/;

/** Every settlement line or rate field is reached by a scroll to it somewhere before it is used. */
function unscrolled(flow: string): string[] {
  const seen = new Set<string>();
  const bad: string[] = [];
  for (const s of steps(flow)) {
    const sc = scrollTarget(s);
    if (sc) seen.add(sc);
    const t = target(s);
    if (t && NEEDS_SCROLL.test(t) && !seen.has(t) && !s.includes("notVisible")) {
      // a wait right after a scroll to the same row (other amount text) is fine
      const prev = [...seen].some((x) => x.split(" ").slice(0, 3).join(" ") === t.split(" ").slice(0, 3).join(" "));
      if (!prev) bad.push(t);
    }
  }
  return bad;
}

describe("FX Tổng kết flows scroll to their targets (#1031)", () => {
  for (const f of ["group-fx-summary.yaml", "group-fx-pay.yaml", "group-fx-summary-norate.yaml"]) {
    it(`${f} scrolls before asserting or tapping`, () => {
      expect(unscrolled(f)).toEqual([]);
    });
  }

  it("keeps the original assertions", () => {
    const all = (f: string) => fs.readFileSync(path.join(root, f), "utf8");
    const sum = all("group-fx-summary.yaml");
    for (const t of ["Bình trả Tôi 923.000đ", "35,50 USD", "Tôi trả An 260.000đ", "10,00 USD", "1 USD = 26.000đ"])
      expect(sum).toContain(`- assertVisible: "${t}"`);
    const pay = all("group-fx-pay.yaml");
    for (const t of ["923.000đ", "Nội dung: New York Binh", "Đã trả 500.000đ", "16,27 USD", "423.000đ"])
      expect(pay).toContain(`- assertVisible: "${t}"`);
    expect(pay).toContain('visible: "Bình trả Tôi 423.000đ"');
    expect(pay.trimEnd().endsWith('visible: "Bình trả Tôi 923.000đ"\n    timeout: 10000')).toBe(true);
    const nr = all("group-fx-summary-norate.yaml");
    for (const t of ["Chưa có tỷ giá", "Bình trả Tôi 35,50 USD", "Bình trả Tôi 923.000đ", "1 USD = 26.000đ"])
      expect(nr).toContain(`- assertVisible: "${t}"`);
  });

  it("takes the FxSummary screenshot after scrolling to the debt lines", () => {
    const s = steps("group-fx-summary.yaml");
    const i = s.findIndex((x) => x.startsWith("- takeScreenshot: FxSummary"));
    expect(scrollTarget(s[i - 1])).toBe("Bình trả Tôi 923.000đ");
  });
});
