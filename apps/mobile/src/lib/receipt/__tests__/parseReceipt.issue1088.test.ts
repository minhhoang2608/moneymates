import { parseReceipt } from "../parseReceipt";
import { all, stripDiacritics } from "./fixtures/issue1084";
import { techcombank } from "./fixtures/issue1088";

const dToD = (s: string) => s.replace(/đ/g, "d").replace(/Đ/g, "D");
const MSG = "NGUYEN VAN B chuyen tien";

describe("#1088 message and unknown labels", () => {
  it.each([
    ["as is", (s: string) => s],
    ["without diacritics", stripDiacritics],
    ["đ read as d", dToD],
  ])("AC1: %s", (_n, f) => {
    const r = parseReceipt(techcombank.map(f));
    expect(r.message).toBe(MSG);
    expect(r.paidAt).toBe("2026-12-25T14:43:00.000Z");
    expect(r.transactionId).toBe("FT00000000000");
  });

  const labels = ["Ngày thực hiện", "Ngày giao dịch", "Ngày chuyển", "Thời gian thực hiện", "Thời gian chuyển"];
  const layouts: [string, (l: string) => string[]][] = [
    ["colon", (l) => [`${l}: 25/12/2026 21:43`]],
    ["pipe", (l) => [`${l} | 25/12/2026 21:43`]],
    ["same line", (l) => [`${l} 25/12/2026 21:43`]],
    ["above", (l) => [l, "25/12/2026 21:43"]],
  ];
  const cases = labels.flatMap((l) => layouts.map(([n, f]) => [l, n, f] as const));
  it.each(cases)("AC2: %s (%s)", (l, _n, f) => {
    for (const t of [(s: string) => s, stripDiacritics]) {
      const r = parseReceipt(["-50.000đ", "Nội dung", MSG, ...f(l)].map(t));
      expect(r.paidAt).toBe("2026-12-25T14:43:00.000Z");
      expect(r.message).toBe(t(MSG));
      expect(r.recipient).toBeNull();
      expect(r.transactionId).toBeNull();
    }
  });

  it.each(["25/12/2026 21:43", "25/12/2026", "50.000đ", "AB0000000001"])("AC3: invented label before %s", (v) => {
    const r = parseReceipt(["Lời nhắn", MSG, "Khung giờ xử lý", v]);
    expect(r.message).toBe(MSG);
  });

  it("AC3: an unknown line followed by plain text is still joined", () => {
    const r = parseReceipt(["Lời nhắn", MSG, "Khung giờ xử lý", "nhanh"]);
    expect(r.message).toBe(`${MSG} Khung giờ xử lý`);
  });

  it.each(all.map((c) => [c.name, c] as const))("AC4: %s unchanged", (_n, c) => {
    expect(parseReceipt(c.rows)).toEqual(c.expected);
  });
});
