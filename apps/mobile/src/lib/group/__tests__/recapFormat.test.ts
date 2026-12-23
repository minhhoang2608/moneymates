import { chartColors } from "@/theme/tokens";

import { formatRecapDay, recapCategoryColors } from "../recapFormat";

const REST = "rest";

it.each([
  ["2026-12-20", "Chủ nhật, 20/12"],
  ["2027-01-10", "Chủ nhật, 10/01"],
  ["2027-01-11", "Thứ 2, 11/01"],
])("formatRecapDay %s", (day, label) => {
  expect(formatRecapDay(day)).toBe(label);
});

describe("recapCategoryColors", () => {
  it("keeps the design colour of Lưu trú, Ăn uống and Di chuyển in any order", () => {
    expect(recapCategoryColors(["Di chuyển", "Ăn uống", "Lưu trú"], REST)).toEqual([
      chartColors[2],
      chartColors[1],
      chartColors[0],
    ]);
  });

  it("gives the first other category the fourth colour and the rest neutral", () => {
    expect(recapCategoryColors(["Mua sắm", "Khác", "Giải trí"], REST)).toEqual([chartColors[3], REST, REST]);
    expect(recapCategoryColors(["Khác", "Mua sắm"], REST)).toEqual([REST, chartColors[3]]);
  });
});
