import { parseMoneyInput } from "../parseMoneyInput";

describe("parseMoneyInput", () => {
  it.each([
    ["12,50", 2, 1250],
    ["12,5", 2, 1250],
    ["12", 2, 1200],
    ["1.234,56", 2, 123456],
    ["1500", 0, 1500],
    ["1.500", 0, 1500],
    [" 7,05 ", 2, 705],
  ])("%j (%i digits) → %i", (text, digits, minor) => {
    expect(parseMoneyInput(text, digits)).toEqual({ ok: true, minor });
  });
  it.each([
    ["12,50", 0],
    ["12,505", 2],
    ["12.50", 2],
    ["50k", 2],
    ["1tr2", 0],
    ["0", 2],
    ["0,00", 2],
    ["", 2],
    ["-5", 2],
    ["abc", 0],
    ["12,", 2],
    ["1,2,3", 2],
    ["99999999999999999999", 0],
  ])("%j (%i digits) is invalid", (text, digits) => {
    expect(parseMoneyInput(text, digits)).toEqual({ ok: false });
  });
});
