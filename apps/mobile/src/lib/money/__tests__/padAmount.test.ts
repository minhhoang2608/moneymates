import { interpretPadInput, interpretPadInputIn, padKeyAccepts } from "../padAmount";
import { minorToInputText } from "../minorText";

describe("interpretPadInput", () => {
  it("treats 1–3 digits as thousands with ×10 and ×100 suggestions", () => {
    expect(interpretPadInput("200")).toEqual({ vnd: 200_000, suggestions: [200_000, 2_000_000, 20_000_000] });
    expect(interpretPadInput("5").vnd).toBe(5_000);
  });
  it("takes longer digit strings literally", () => {
    expect(interpretPadInput("1500")).toEqual({ vnd: 1_500, suggestions: [] });
    expect(interpretPadInput("200000").vnd).toBe(200_000);
  });
  it("parses shorthand", () => {
    expect(interpretPadInput("50k").vnd).toBe(50_000);
    expect(interpretPadInput("1tr2").vnd).toBe(1_200_000);
  });
  it("rejects zero, empty, garbage and unsafe integers", () => {
    for (const t of ["", "0", "000", "abc", "99999999999999999999"]) expect(interpretPadInput(t).vnd).toBeNull();
  });
});

describe("pad in other currencies (#874)", () => {
  const usd = { code: "USD", minorDigits: 2 };
  const jpy = { code: "JPY", minorDigits: 0 };
  it("VND reads as before", () => {
    expect(interpretPadInputIn("200", { code: "VND", minorDigits: 0 })).toEqual(interpretPadInput("200"));
  });
  it("USD reads minor units without suggestions", () => {
    expect(interpretPadInputIn("12,5", usd)).toEqual({ vnd: 1250, suggestions: [] });
    expect(interpretPadInputIn("200", usd)).toEqual({ vnd: 20000, suggestions: [] });
    expect(interpretPadInputIn("12,", usd).vnd).toBe(1200);
  });
  it("JPY 1500 is 1500 with no suggestions", () => {
    expect(interpretPadInputIn("1500", jpy)).toEqual({ vnd: 1500, suggestions: [] });
  });
  it("padKeyAccepts ignores a comma where there are no decimals", () => {
    expect(padKeyAccepts("12", ",", 0)).toBe(false);
    expect(padKeyAccepts("12", ",", 2)).toBe(true);
    expect(padKeyAccepts("12,5", ",", 2)).toBe(false);
    expect(padKeyAccepts("", ",", 2)).toBe(false);
    expect(padKeyAccepts("12,50", "1", 2)).toBe(false);
    expect(padKeyAccepts("12,5", "0", 2)).toBe(true);
    expect(padKeyAccepts("", "000", 0)).toBe(false);
  });
  it("minorToInputText", () => {
    expect(minorToInputText(334, 2)).toBe("3,34");
    expect(minorToInputText(5, 2)).toBe("0,05");
    expect(minorToInputText(334000, 0)).toBe("334000");
  });
});
