import { vi } from "../vi";

function strings(node: unknown, out: string[] = []): string[] {
  if (typeof node === "string") out.push(node);
  else if (typeof node === "function") {
    try {
      const r = (node as (...a: unknown[]) => unknown)("A", 1, 2, 3);
      strings(r, out);
    } catch {
      // helpers that need other argument shapes are skipped
    }
  } else if (Array.isArray(node)) node.forEach((n) => strings(n, out));
  else if (node && typeof node === "object") Object.values(node).forEach((n) => strings(n, out));
  return out;
}

describe("Vietnamese wording", () => {
  it("AC2: no user-facing 'giao dịch' where the boards say 'khoản chi'", () => {
    const bad = strings(vi).filter((s) => /giao dịch/i.test(s));
    expect(bad).toEqual([]);
  });

  it("uses the board sentence for the category note", () => {
    expect(vi.categories.note).toBe("Xoá danh mục thì các khoản chi cũ chuyển sang “Khác”.");
  });
});
