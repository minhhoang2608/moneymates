import { interpretPadInput } from "../padAmount";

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
