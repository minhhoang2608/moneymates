import { cleanExpenseName, pickName, spendWordsBeside, trimSpendWords } from "../expenseName";

describe("expenseName", () => {
  it("spendWordsBeside finds hết/tốn only directly before an amount", () => {
    const shadow = ["banh", "het", "han", "20k"];
    expect(spendWordsBeside(shadow, [{ start: 3 }])).toEqual([]);
    expect(spendWordsBeside(["an", "trua", "het", "50k"], [{ start: 3 }])).toEqual([2]);
    expect(spendWordsBeside(["ca", "phe", "ton", "40k"], [{ start: 3 }])).toEqual([2]);
    expect(spendWordsBeside(["het", "50k"], [{ start: 0 }])).toEqual([]);
  });

  it("cleanExpenseName trims punctuation and spaces", () => {
    expect(cleanExpenseName("  ăn  sáng, ")).toBe("ăn sáng");
  });

  it("trimSpendWords drops a leading or trailing hết/tốn only", () => {
    expect(trimSpendWords("sáng hết")).toBe("sáng");
    expect(trimSpendWords("hết tiền nước")).toBe("tiền nước");
    expect(trimSpendWords("bánh hết hạn")).toBe("bánh hết hạn");
    expect(trimSpendWords("hết")).toBe("");
  });

  it("pickName keeps the verb the AI lost and never brings hết back", () => {
    expect(pickName("ăn sáng", "sáng")).toBe("ăn sáng");
    expect(pickName("ăn sáng", "sáng hết")).toBe("ăn sáng");
    expect(pickName("", "sáng hết")).toBe("sáng");
    expect(pickName("hôm qua đi chơi với mấy đứa", "Đi chơi")).toBe("Đi chơi");
    expect(pickName("ăn sáng", null)).toBe("ăn sáng");
  });
});
