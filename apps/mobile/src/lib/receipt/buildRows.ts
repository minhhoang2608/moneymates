import type { RecognizedLine, TextBox } from "./textRecognizer";

type Boxed = { text: string; box: TextBox };

const SEPARATOR = " | ";

function isBoxed(l: string | RecognizedLine): l is Boxed {
  return typeof l !== "string" && !!l.box;
}

type Row = { top: number; bottom: number; cells: Boxed[] };

/**
 * Rebuild recognised lines into rows: lines whose vertical centres overlap share a row, ordered left to
 * right and joined with ` | `; rows run top to bottom. When any line has no position, the texts are
 * returned in input order, unchanged.
 */
export function buildRows(lines: Array<string | RecognizedLine>): string[] {
  const texts = lines.map((l) => (typeof l === "string" ? l : l.text));
  if (lines.length === 0 || !lines.every(isBoxed)) return texts;

  const centre = (b: TextBox) => b.y + b.height / 2;
  const sorted = [...(lines as Boxed[])].sort((a, b) => centre(a.box) - centre(b.box));
  const rows: Row[] = [];
  for (const line of sorted) {
    const { y, height } = line.box;
    const c = centre(line.box);
    const row = rows.find((r) => {
      const rc = (r.top + r.bottom) / 2;
      return (c >= r.top && c <= r.bottom) || (rc >= y && rc <= y + height);
    });
    if (row) {
      row.cells.push(line);
      row.top = Math.min(row.top, y);
      row.bottom = Math.max(row.bottom, y + height);
    } else {
      rows.push({ top: y, bottom: y + height, cells: [line] });
    }
  }
  return rows
    .sort((a, b) => a.top + a.bottom - (b.top + b.bottom))
    .map((r) =>
      r.cells
        .sort((a, b) => a.box.x - b.box.x)
        .map((c) => c.text)
        .join(SEPARATOR),
    );
}
