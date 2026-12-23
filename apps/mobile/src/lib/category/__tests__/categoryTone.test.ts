import { pastels } from "@/theme/tokens";

import { DEFAULT_CATEGORIES } from "../defaults";
import { CATEGORY_COLORS, categoryTone } from "../palette";

const toneOf = (name: string) => categoryTone(DEFAULT_CATEGORIES.find((c) => c.name === name)!.color);

it("maps the default categories to the pairs in docs/design/README.md", () => {
  expect(["Ăn uống", "Di chuyển", "Lưu trú", "Mua sắm"].map(toneOf)).toEqual(["green", "orange", "violet", "blue"]);
});

it("gives every colour a category can store a real pair, except the grey of Khác", () => {
  for (const color of CATEGORY_COLORS) {
    const tone = categoryTone(color.toLowerCase());
    if (tone === null) expect(color).toBe("#4B5563");
    else expect(pastels.dark[tone]).toBeDefined();
  }
});

it("is neutral for an unknown or missing colour", () => {
  expect(categoryTone("#123456")).toBeNull();
  expect(categoryTone(undefined)).toBeNull();
});
