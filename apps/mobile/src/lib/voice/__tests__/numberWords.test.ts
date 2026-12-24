import { hasNumberWord, parseNumberWords } from "../numberWords";

const run = (s: string) => parseNumberWords(s.split(/\s+/).filter(Boolean));

describe("parseNumberWords", () => {
  it.each([
    ["năm mươi nghìn", 50_000],
    ["hai mươi lăm nghìn", 25_000],
    ["một trăm linh năm nghìn", 105_000],
    ["mười lăm nghìn", 15_000],
    ["một triệu rưỡi", 1_500_000],
    ["hai triệu ba trăm nghìn", 2_300_000],
    ["ba trăm ngàn", 300_000],
    ["hai tỷ", 2_000_000_000],
    ["hai trăm rưỡi nghìn", 250_000],
    ["hai trăm nghìn", 200_000],
    ["nam muoi nghin", 50_000],
  ])("%s → %d", (s, vnd) => {
    const r = run(s);
    expect(r?.vnd).toBe(vnd);
    expect(r?.consumed).toBe(s.split(" ").length);
    expect(Number.isInteger(r?.vnd)).toBe(true);
  });

  it.each([["trăm hai"], [""], ["hai trăm"], ["nghìn"], ["phở"]])("%j → null", (s) => {
    expect(run(s)).toBeNull();
  });

  it("stops at the first non-number word", () => {
    expect(run("năm mươi nghìn với ba")).toEqual({ vnd: 50_000, consumed: 3 });
  });
});

describe("parseNumberWords short forms (#731)", () => {
  it.each([
    ["hai trăm ba chục ngàn", 230_000, 5],
    ["hai tram ba chuc ngan", 230_000, 5],
    ["hai trăm ba chục", 230_000, 4],
    ["trăm rưỡi", 150_000, 2],
    ["tram ruoi", 150_000, 2],
    ["triệu hai", 1_200_000, 2],
    ["trieu hai", 1_200_000, 2],
    ["hai triệu ba", 2_300_000, 3],
    ["triệu rưỡi", 1_500_000, 2],
    ["năm chục", 50_000, 2],
    ["nam chuc", 50_000, 2],
  ])("%s → %d", (s, vnd, consumed) => {
    expect(run(s)).toEqual({ vnd, consumed });
  });

  it.each([["hai trăm"], ["hai tram ba"], ["chục"], ["triệu"], ["trăm hai"], ["củ hai"]])("%j → null", (s) => {
    expect(run(s)).toBeNull();
  });
});

describe("hasNumberWord", () => {
  it("is true for a number word (accented or not) and for a digit", () => {
    expect(hasNumberWord(["ăn", "sáng", "hai", "trăm"])).toBe(true);
    expect(hasNumberWord(["an", "sang", "HAI"])).toBe(true);
    expect(hasNumberWord(["ăn", "sáng", "2", "người"])).toBe(true);
  });
  it("is false for plain words", () => {
    expect(hasNumberWord(["ăn", "sáng"])).toBe(false);
    expect(hasNumberWord([])).toBe(false);
  });
});
