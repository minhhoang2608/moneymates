import { buildRows } from "../buildRows";

const L = (text: string, x: number, y: number, width = 100, height = 20) => ({ text, box: { x, y, width, height } });

describe("buildRows", () => {
  it("AC2: pairs a label column with its value column, rows top to bottom", () => {
    const lines = [
      L("TRAN THI B", 200, 103),
      L("50.000 VND", 200, 143),
      L("Người nhận", 10, 100),
      L("Số tiền", 10, 140),
    ];
    expect(buildRows(lines)).toEqual(["Người nhận | TRAN THI B", "Số tiền | 50.000 VND"]);
  });

  it("keeps a full-width title alone and orders shuffled input top to bottom", () => {
    const lines = [L("Số tiền", 10, 140), L("50.000 VND", 200, 141), L("Chuyển khoản thành công", 10, 20, 400)];
    expect(buildRows(lines)).toEqual(["Chuyển khoản thành công", "Số tiền | 50.000 VND"]);
  });

  it("orders three cells in a row by x", () => {
    expect(buildRows([L("c", 300, 10), L("a", 10, 12), L("b", 150, 9)])).toEqual(["a | b | c"]);
  });

  it("joins a tall value box only to the row its centre falls in", () => {
    const lines = [L("Ngân hàng", 10, 100), L("Số tiền", 10, 140), L("50.000 VND", 200, 128, 100, 40)];
    expect(buildRows(lines)).toEqual(["Ngân hàng", "Số tiền | 50.000 VND"]);
  });

  it("AC3: missing positions keep the input order", () => {
    expect(buildRows(["b", "a"])).toEqual(["b", "a"]);
    expect(buildRows([L("b", 0, 50), { text: "a" }, L("c", 0, 10)])).toEqual(["b", "a", "c"]);
    expect(buildRows([])).toEqual([]);
  });
});
