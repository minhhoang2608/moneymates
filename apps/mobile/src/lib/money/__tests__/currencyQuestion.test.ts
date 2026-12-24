import { groupCurrencyQuestion } from "../currencyQuestion";

it("asks in the group's currency", () => {
  expect(groupCurrencyQuestion("Bangkok", "USD")).toBe("Nhóm Bangkok dùng USD. Khoản này hết bao nhiêu USD?");
});
