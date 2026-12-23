import { nameFromSentence } from "../aiExpense";
import { parseAmountAnswer } from "..";

describe("nameFromSentence", () => {
  it.each([
    ["cà phê tùng", "Mình trả Cà phê Tùng, 200k", "Cà phê Tùng"],
    ["vé tham quan", "vé vào cổng tham quan 160k", "vé tham quan"],
    ["quan vé", "vé tham quan 160k", null],
    ["phở bò", "phở 50k", null],
    ["", "phở 50k", null],
    [null, "phở 50k", null],
  ])("%s in %s → %s", (name, sentence, want) => {
    expect(nameFromSentence(name, sentence)).toBe(want);
  });
});

describe("parseAmountAnswer", () => {
  it.each([
    ["200k", 200_000],
    ["200", 200_000],
    ["hết 200k", 200_000],
    ["hai trăm nghìn", 200_000],
    ["khoảng 1tr2 nha", 1_200_000],
    ["phở 50k", null],
    ["200k 300k", null],
    ["không nhớ", null],
  ])("%s → %s", (text, want) => {
    expect(parseAmountAnswer(text)).toBe(want);
  });
});
