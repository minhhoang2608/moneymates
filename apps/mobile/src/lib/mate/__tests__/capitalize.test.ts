import { capitalizeFirst } from "../capitalize";

describe("capitalizeFirst", () => {
  it.each([
    ["ăn sáng", "Ăn sáng"],
    ["đi chợ", "Đi chợ"],
    ["hom bua an sang", "Hom bua an sang"],
    ["Tiền nước", "Tiền nước"],
    ["", ""],
  ])("%s → %s", (a, b) => {
    expect(capitalizeFirst(a)).toBe(b);
  });
});
