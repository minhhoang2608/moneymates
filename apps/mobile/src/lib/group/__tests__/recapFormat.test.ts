import { formatRecapDay } from "../recapFormat";

it.each([
  ["2026-12-20", "Chủ Nhật, 20/12"],
  ["2027-01-10", "Chủ Nhật, 10/01"],
  ["2027-01-11", "Thứ Hai, 11/01"],
])("formatRecapDay %s", (day, label) => {
  expect(formatRecapDay(day)).toBe(label);
});
