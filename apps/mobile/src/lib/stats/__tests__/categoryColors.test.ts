import { chartColors } from "@/theme/tokens";

import { categoryChartColors } from "../categoryColors";

const REST = "rest";

describe("categoryChartColors", () => {
  it("keeps the design colour of Lưu trú, Ăn uống and Di chuyển in any order", () => {
    expect(categoryChartColors(["Di chuyển", "Ăn uống", "Lưu trú"], REST)).toEqual([
      chartColors[2],
      chartColors[1],
      chartColors[0],
    ]);
  });

  it("gives the first other category the fourth colour and the rest neutral", () => {
    expect(categoryChartColors(["Mua sắm", "Khác", "Giải trí"], REST)).toEqual([chartColors[3], REST, REST]);
    expect(categoryChartColors(["Khác", "Mua sắm"], REST)).toEqual([REST, chartColors[3]]);
  });

  it("matches decomposed (NFD) names the same", () => {
    expect(categoryChartColors(["Lưu trú".normalize("NFD")], REST)).toEqual([chartColors[0]]);
  });

  it("does not shift colours when a month has no Lưu trú", () => {
    expect(categoryChartColors(["Ăn uống", "Di chuyển", "Mua sắm", "Khác"], REST)).toEqual([
      chartColors[1],
      chartColors[2],
      chartColors[3],
      REST,
    ]);
  });
});
