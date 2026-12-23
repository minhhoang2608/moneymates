import { parsePaymentInput } from "../parsePaymentInput";

describe("parsePaymentInput", () => {
  it.each([
    ["300.000đ", 300000],
    ["300.000 đ", 300000],
    ["300000", 300000],
    ["300k", 300000],
    ["1tr2", 1200000],
    ["0", 0],
    ["0đ", 0],
    ["000", 0],
    ["-5000", -1],
    ["", null],
    ["abc", null],
    ["12.5", null],
  ])("%s -> %s", (text, expected) => expect(parsePaymentInput(text)).toBe(expected));
});
