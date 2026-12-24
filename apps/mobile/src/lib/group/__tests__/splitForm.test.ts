import { formatVnd } from "@/lib/money";

import {
  EQUAL_SPLIT,
  percentText,
  splitFromStored,
  splitProblem,
  toggleSplitMember,
  typeSplitValue,
  viewSplit,
} from "../splitForm";

const IDS = ["a", "b", "c"];
const amounts = (v: ReturnType<typeof viewSplit>) => v.draft.preview.map((s) => s.amount);

describe("viewSplit: Chia đều", () => {
  it("AC2: 1.000.000 among 3, the remainder goes to the first", () => {
    const v = viewSplit(EQUAL_SPLIT, IDS, 1_000_000);
    expect(amounts(v)).toEqual([333_334, 333_333, 333_333]);
    expect(splitProblem(v.draft)).toBeNull();
  });

  it("AC2: unticking one person splits again among the rest, ticking brings them back", () => {
    const without = toggleSplitMember(EQUAL_SPLIT, "a");
    expect(viewSplit(without, IDS, 1_000_001).draft.preview).toEqual([
      { memberId: "b", amount: 500_001 },
      { memberId: "c", amount: 500_000 },
    ]);
    expect(amounts(viewSplit(toggleSplitMember(without, "a"), IDS, 1_000_000))).toHaveLength(3);
  });

  it("nobody ticked is a problem", () => {
    const none = IDS.reduce(toggleSplitMember, EQUAL_SPLIT);
    expect(splitProblem(viewSplit(none, IDS, 1000).draft)).toBe("Chọn ít nhất một người");
  });
});

describe("viewSplit: Số tiền", () => {
  const form = { ...EQUAL_SPLIT, mode: "amount" as const };

  it("starts from the equal split and follows the amount until the user types", () => {
    expect(viewSplit(form, IDS, 1_000_000).amountInputs).toEqual({ a: "333334", b: "333333", c: "333333" });
    expect(viewSplit(form, IDS, 1_000_000).draft.ok).toBe(true);
    expect(viewSplit(form, IDS, 900_000).amountInputs.a).toBe("300000");
  });

  it("AC1: 400.000 / 400.000 / 100.000 of 1.000.000 is 100.000đ short", () => {
    const typed = { ...form, amountInputs: { a: "400000", b: "400k", c: "100000" } };
    const { draft } = viewSplit(typed, IDS, 1_000_000);
    expect(draft).toMatchObject({ ok: false, shares: [], status: { kind: "short", diff: 100_000 } });
    expect(splitProblem(draft)).toBe(`Còn thiếu ${formatVnd(100_000)}`);
  });

  it("too much, an empty field and text that is no amount", () => {
    const view = viewSplit(form, IDS, 900_000);
    const over = typeSplitValue(form, view, "a", "350000");
    expect(splitProblem(viewSplit(over, IDS, 900_000).draft)).toBe(`Dư ${formatVnd(50_000)}`);
    const empty = typeSplitValue(form, view, "a", "");
    expect(splitProblem(viewSplit(empty, IDS, 900_000).draft)).toBe(`Còn thiếu ${formatVnd(300_000)}`);
    const bad = typeSplitValue(form, view, "a", "abc");
    expect(splitProblem(viewSplit(bad, IDS, 900_000).draft)).toBe("Nhập đủ giá trị hợp lệ");
  });
});

describe("viewSplit: Phần trăm", () => {
  const form = { ...EQUAL_SPLIT, mode: "percent" as const };

  it("starts at exactly 100% and gives whole VND that add up to the amount", () => {
    const v = viewSplit(form, IDS, 1_000_000);
    expect(v.percentInputs).toEqual({ a: "33,34", b: "33,33", c: "33,33" });
    expect(amounts(v).reduce((x, y) => x + y, 0)).toBe(1_000_000);
    expect(amounts(v).every(Number.isSafeInteger)).toBe(true);
  });

  it("AC3: any other total shows the difference", () => {
    const problem = (a: string) =>
      splitProblem(viewSplit({ ...form, percentInputs: { a, b: "25", c: "25" } }, IDS, 1_000_000).draft);
    expect(problem("40")).toBe("Còn thiếu 10%");
    expect(problem("52,5")).toBe("Dư 2,5%");
    expect(problem("50")).toBeNull();
  });
});

describe("splitFromStored (#556)", () => {
  it("equal: members without a share stay out and the shares follow a new amount", () => {
    const form = splitFromStored(
      "equal",
      [
        { memberId: "a", amount: 50, value: null },
        { memberId: "c", amount: 50, value: null },
      ],
      IDS,
    );
    expect(form).toEqual({ ...EQUAL_SPLIT, unticked: ["b"] });
    expect(amounts(viewSplit(form, IDS, 300_001))).toEqual([150_001, 150_000]);
  });

  it("amount: keeps the stored amounts, so a new total no longer matches", () => {
    const form = splitFromStored(
      "amount",
      [
        { memberId: "a", amount: 500_000, value: 500_000 },
        { memberId: "b", amount: 300_000, value: 300_000 },
      ],
      IDS,
    );
    expect(amounts(viewSplit(form, IDS, 800_000))).toEqual([500_000, 300_000]);
    expect(splitProblem(viewSplit(form, IDS, 900_000).draft)).toBe("Còn thiếu 100.000đ");
  });

  it("percent: basis points survive the round trip through the text fields", () => {
    const form = splitFromStored(
      "percent",
      [
        { memberId: "a", amount: 0, value: 3_334 },
        { memberId: "b", amount: 0, value: 3_333 },
        { memberId: "c", amount: 0, value: 3_333 },
      ],
      IDS,
    );
    expect(viewSplit(form, IDS, 1_000_000).draft.shares.map((s) => s.bp)).toEqual([3_334, 3_333, 3_333]);
  });
});

it("percentText drops trailing zeros", () => {
  expect([10_000, 3_334, 250, 5].map(percentText)).toEqual(["100", "33,34", "2,5", "0,05"]);
});

describe("in a USD group (#874)", () => {
  const usd = { code: "USD", nameVi: "Đô la Mỹ", minorDigits: 2 } as const;
  it("AC3: 10,00 among 3 prefills 3,34 / 3,33 / 3,33", () => {
    const v = viewSplit({ ...EQUAL_SPLIT, mode: "amount" }, IDS, 1000, usd);
    expect(v.amountInputs).toEqual({ a: "3,34", b: "3,33", c: "3,33" });
    expect(v.draft.ok).toBe(true);
    expect(amounts(v)).toEqual([334, 333, 333]);
  });
  it("AC4: by amount 3,00 + 3,00 of 10,00 blocks with the short message", () => {
    const form = { ...EQUAL_SPLIT, mode: "amount" as const, amountInputs: { a: "3,00", b: "3,00", c: "" } };
    const v = viewSplit(form, IDS, 1000, usd);
    expect(v.draft.status).toEqual({ kind: "short", diff: 400 });
    expect(splitProblem(v.draft, usd)).toContain("4,00 USD");
  });
  it("AC4: by percent 50 + 40 still blocks", () => {
    const form = { ...EQUAL_SPLIT, mode: "percent" as const, percentInputs: { a: "50", b: "40", c: "0" } };
    expect(viewSplit(form, IDS, 1000, usd).draft.status.kind).toBe("percentNot100");
  });
  it("a stored amount split reads back as decimal text", () => {
    const f = splitFromStored("amount", [{ memberId: "a", amount: 334, value: 334 }], IDS, usd);
    expect(f.amountInputs).toEqual({ a: "3,34" });
  });
});
