import { DEFAULT_CATEGORIES } from "../../category/defaults";
import { computeTripRecap, type RecapExpense, type RecapGroup, type RecapMember } from "../tripRecap";

const cat = (name: string) => DEFAULT_CATEGORIES.find((c) => c.name === name && c.type === "expense")!.id;
const FOOD = cat("Ăn uống");
const STAY = cat("Lưu trú");
const CATEGORIES = DEFAULT_CATEGORIES.map((c) => ({ id: c.id, name: c.name }));

const group: RecapGroup = { id: "g1", name: "Đà Lạt", start_date: "2027-01-10", end_date: "2027-01-12" };
const members: RecapMember[] = [
  { id: "me", name: "", is_me: true },
  { id: "an", name: "An", is_me: false },
  { id: "binh", name: "Bình", is_me: false },
  { id: "chi", name: "Chi", is_me: false },
];
const exp = (over: Partial<RecapExpense> & Pick<RecapExpense, "id" | "amount">): RecapExpense => ({
  occurred_at: "2027-01-10T05:00:00.000Z",
  category_id: FOOD,
  paid_by_member_id: "me",
  note: "",
  ...over,
});
const daLat: RecapExpense[] = [
  exp({ id: "e1", note: "Khách sạn", amount: 2_400_000, category_id: STAY, paid_by_member_id: "me" }),
  exp({ id: "e2", note: "Lẩu", amount: 800_000, occurred_at: "2027-01-11T12:00:00.000Z", paid_by_member_id: "an" }),
  exp({ id: "e3", note: "Cà phê", amount: 120_000, occurred_at: "2027-01-11T02:00:00.000Z", paid_by_member_id: "an" }),
];

describe("computeTripRecap", () => {
  it("AC1: computes every highlight for the Đà Lạt trip", () => {
    const r = computeTripRecap(group, members, daLat, CATEGORIES)!;
    expect(r).toMatchObject({
      groupName: "Đà Lạt",
      startDate: "2027-01-10",
      endDate: "2027-01-12",
      people: 4,
      expenses: 3,
      total: 3_320_000,
      average: 830_000,
      topPayer: { memberId: "me", isMe: true, amount: 2_400_000 },
      biggestDay: { day: "2027-01-10", amount: 2_400_000 },
      largestExpense: { id: "e1", name: "Khách sạn", amount: 2_400_000 },
      mostExpensiveMeal: { id: "e2", name: "Lẩu", amount: 800_000 },
    });
    expect(r.categories).toEqual([
      { categoryId: STAY, name: "Lưu trú", amount: 2_400_000 },
      { categoryId: FOOD, name: "Ăn uống", amount: 920_000 },
    ]);
  });

  it("AC2: no Ăn uống expense gives a null meal, the rest is still returned", () => {
    const r = computeTripRecap(group, members, [daLat[0]], CATEGORIES)!;
    expect(r.mostExpensiveMeal).toBeNull();
    expect(r.largestExpense.name).toBe("Khách sạn");
    expect(r.total).toBe(2_400_000);
  });

  it("AC2: a group without start and end dates gives null dates", () => {
    const r = computeTripRecap({ ...group, start_date: null, end_date: null }, members, daLat, CATEGORIES)!;
    expect(r.startDate).toBeNull();
    expect(r.endDate).toBeNull();
    expect(r.expenses).toBe(3);
    expect(r.topPayer?.memberId).toBe("me");
  });

  it("AC3: zero expenses gives null", () => {
    expect(computeTripRecap(group, members, [], CATEGORIES)).toBeNull();
  });

  it("AC3: only soft-deleted expenses gives null", () => {
    const deleted = daLat.map((e) => ({ ...e, deleted_at: "2027-01-13T00:00:00.000Z" }));
    expect(computeTripRecap(group, members, deleted, CATEGORIES)).toBeNull();
  });

  it("AC4: equal top payers resolve to the earliest payment, then member id", () => {
    const r = computeTripRecap(
      group,
      members,
      [
        exp({ id: "x1", amount: 100_000, occurred_at: "2027-01-11T00:00:00.000Z", paid_by_member_id: "an" }),
        exp({ id: "x2", amount: 100_000, occurred_at: "2027-01-10T00:00:00.000Z", paid_by_member_id: "chi" }),
      ],
      CATEGORIES,
    )!;
    expect(r.topPayer?.memberId).toBe("chi");
    const sameTime = computeTripRecap(
      group,
      members,
      [
        exp({ id: "x1", amount: 100_000, paid_by_member_id: "chi" }),
        exp({ id: "x2", amount: 100_000, paid_by_member_id: "binh" }),
      ],
      CATEGORIES,
    )!;
    expect(sameTime.topPayer?.memberId).toBe("binh");
  });

  it("AC4: equal biggest days resolve to the earliest day", () => {
    const r = computeTripRecap(
      group,
      members,
      [
        exp({ id: "a", amount: 300_000, occurred_at: "2027-01-12T03:00:00.000Z" }),
        exp({ id: "b", amount: 300_000, occurred_at: "2027-01-11T03:00:00.000Z" }),
      ],
      CATEGORIES,
    )!;
    expect(r.biggestDay).toEqual({ day: "2027-01-11", amount: 300_000 });
  });

  it("AC4: days are grouped by the local (UTC+7) date of the expense", () => {
    const r = computeTripRecap(
      group,
      members,
      [
        // 2027-01-10 23:30 local and 2027-01-11 06:00 local.
        exp({ id: "a", amount: 100_000, occurred_at: "2027-01-10T16:30:00.000Z" }),
        exp({ id: "b", amount: 150_000, occurred_at: "2027-01-10T23:00:00.000Z" }),
        exp({ id: "c", amount: 200_000, occurred_at: "2027-01-10T03:00:00.000Z" }),
      ],
      CATEGORIES,
    )!;
    expect(r.biggestDay).toEqual({ day: "2027-01-10", amount: 300_000 });
  });

  it("AC4: equal largest expenses and meals resolve to the earliest, then id", () => {
    const r = computeTripRecap(
      group,
      members,
      [
        exp({ id: "z", note: "Bún bò", amount: 500_000, occurred_at: "2027-01-11T05:00:00.000Z" }),
        exp({ id: "b", note: "Nem nướng", amount: 500_000, occurred_at: "2027-01-10T05:00:00.000Z" }),
        exp({ id: "a", note: "Bánh tráng", amount: 500_000, occurred_at: "2027-01-10T05:00:00.000Z" }),
      ],
      CATEGORIES,
    )!;
    expect(r.largestExpense.id).toBe("a");
    expect(r.mostExpensiveMeal?.id).toBe("a");
  });

  it("AC4: the average is floored integer VND", () => {
    const r = computeTripRecap(group, members.slice(0, 3), [exp({ id: "a", amount: 100_000 })], CATEGORIES)!;
    expect(r.average).toBe(33_333);
    expect(Number.isInteger(r.average)).toBe(true);
  });

  it("AC5: soft-deleted expenses and members are ignored", () => {
    const r = computeTripRecap(
      group,
      [...members, { id: "gone", name: "Dũng", is_me: false, deleted_at: "2027-01-09T00:00:00.000Z" }],
      [...daLat, exp({ id: "del", note: "Vé máy bay", amount: 9_000_000, deleted_at: "2027-01-13T00:00:00.000Z" })],
      CATEGORIES,
    )!;
    expect(r.people).toBe(4);
    expect(r.expenses).toBe(3);
    expect(r.total).toBe(3_320_000);
    expect(r.largestExpense.id).toBe("e1");
  });

  it("USD group: amounts stay in cents, average floored in cents, no rate field", () => {
    const usd = { ...group, currency: "USD" };
    const r = computeTripRecap(usd, members.slice(0, 2), [exp({ id: "a", amount: 7101 })], CATEGORIES)!;
    expect(r.currency).toEqual({ code: "USD", nameVi: expect.any(String), minorDigits: 2 });
    expect(r.total).toBe(7101);
    expect(r.average).toBe(3550);
    expect(r.largestExpense.amount).toBe(7101);
    expect(JSON.stringify(r).toLowerCase()).not.toContain("rate");
  });

  it("a missing currency defaults to VND; an unknown code falls back to 2 digits", () => {
    const one = [exp({ id: "a", amount: 1000 })];
    expect(computeTripRecap(group, members, one, CATEGORIES)!.currency.code).toBe("VND");
    const r = computeTripRecap({ ...group, currency: "ZZZ" }, members, one, CATEGORIES)!;
    expect(r.currency).toEqual({ code: "ZZZ", nameVi: "ZZZ", minorDigits: 2 });
  });

  it("AC5: the result has no account number and no debt or balance field", () => {
    const r = computeTripRecap(group, members, daLat, CATEGORIES)!;
    const keys = JSON.stringify(r).toLowerCase();
    for (const word of ["account", "balance", "debt", "owe", "settle", "receivable"]) {
      expect(keys).not.toContain(word);
    }
    expect(Object.keys(r).sort()).toEqual(
      [
        "average",
        "biggestDay",
        "categories",
        "currency",
        "endDate",
        "expenses",
        "groupName",
        "largestExpense",
        "mostExpensiveMeal",
        "people",
        "startDate",
        "topPayer",
        "total",
      ].sort(),
    );
  });

  it("names an unknown category Khác and has no top payer without a payer", () => {
    const r = computeTripRecap(
      group,
      members,
      [exp({ id: "a", amount: 10_000, category_id: "unknown", paid_by_member_id: null })],
      CATEGORIES,
    )!;
    expect(r.categories).toEqual([{ categoryId: "unknown", name: "Khác", amount: 10_000 }]);
    expect(r.topPayer).toBeNull();
    expect(r.mostExpensiveMeal).toBeNull();
  });

  it("rejects non-integer amounts", () => {
    expect(() => computeTripRecap(group, members, [exp({ id: "a", amount: 1.5 })], CATEGORIES)).toThrow();
  });
});
