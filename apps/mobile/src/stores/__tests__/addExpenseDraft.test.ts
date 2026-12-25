import { EQUAL_SPLIT } from "@/lib/group/splitForm";
import { draftChanged, draftSnapshot, useAddExpenseDraft } from "../addExpenseDraft";

beforeEach(() => useAddExpenseDraft.getState().reset());

describe("addExpenseDraft", () => {
  it("switching mode keeps the amount and name", () => {
    const s = useAddExpenseDraft.getState();
    s.setField("amountVnd", 200_000);
    s.setField("name", "Cà phê");
    s.setMode("voice");
    s.setMode("manual");
    const d = useAddExpenseDraft.getState();
    expect([d.mode, d.amountVnd, d.name]).toEqual(["manual", 200_000, "Cà phê"]);
  });
  it("rereadBill asks the Bill tab to read the photo again and keeps the typed fields", () => {
    const s = useAddExpenseDraft.getState();
    s.rereadBill();
    expect(useAddExpenseDraft.getState()).toMatchObject({ mode: "manual", billReread: null });
    s.setField("name", "Cơm");
    s.billFailed("file:///a.jpg", "x");
    s.rereadBill();
    const d = useAddExpenseDraft.getState();
    expect([d.mode, d.billReread, d.name]).toEqual(["bill", "file:///a.jpg", "Cơm"]);
    expect(draftSnapshot(d)).not.toHaveProperty("billReread");
    d.reset();
    expect(useAddExpenseDraft.getState().billReread).toBeNull();
  });
  it("#977: a new photo clears what the first bill wrote and keeps what the user typed", () => {
    const bill = {
      amount: 5010,
      currency: "USD",
      shop: "Pike Place Diner",
      date: "2025-11-22",
      category: null,
      uncertain: [],
      items: [{ name: "Burger", amount: 4000 }],
      service_fee: 1010,
    } as never;
    const s = useAddExpenseDraft.getState();
    s.applyBill("file:///a.jpg", bill, null, { minorDigits: 2 });
    expect(useAddExpenseDraft.getState().amountVnd).toBe(5010);
    s.newBillPhoto("file:///a.jpg");
    expect(useAddExpenseDraft.getState().name).toBe("Pike Place Diner");
    s.newBillPhoto("file:///b.jpg");
    expect(useAddExpenseDraft.getState()).toMatchObject({
      amountText: "",
      amountVnd: null,
      name: "",
      occurredAt: null,
      items: null,
      itemBill: null,
      split: EQUAL_SPLIT,
      toCheck: [],
      fromBill: [],
    });
    s.applyBill("file:///b.jpg", bill, null, { minorDigits: 2 });
    s.setField("amountText", "7,00");
    s.newBillPhoto("file:///c.jpg");
    expect(useAddExpenseDraft.getState()).toMatchObject({ amountText: "7,00", name: "" });
  });
  it("resetKeepGroup clears the entry", () => {
    const s = useAddExpenseDraft.getState();
    s.setField("amountVnd", 5);
    s.setField("categoryTouched", true);
    s.resetKeepGroup();
    const d = useAddExpenseDraft.getState();
    expect(d.amountVnd).toBeNull();
    expect(d.categoryTouched).toBe(false);
  });
  it("loadForEdit seeds every field at once and stays on the manual mode", () => {
    const s = useAddExpenseDraft.getState();
    s.setMode("voice");
    s.loadForEdit({
      amountText: "800000",
      amountVnd: 800_000,
      name: "Ăn tối",
      categoryId: "c1",
      categoryTouched: true,
      payerMemberId: "m1",
      occurredAt: new Date("2026-11-05T03:00:00Z"),
      split: { ...EQUAL_SPLIT, unticked: ["m2"] },
    });
    const d = useAddExpenseDraft.getState();
    expect([d.mode, d.amountVnd, d.name, d.categoryTouched, d.payerMemberId]).toEqual([
      "manual",
      800_000,
      "Ăn tối",
      true,
      "m1",
    ]);
    expect(d.split.unticked).toEqual(["m2"]);
  });
});

describe("draftChanged (#722)", () => {
  const base = draftSnapshot({ ...useAddExpenseDraft.getState() });
  it("is false for equal values, also for a date with the same time", () => {
    expect(draftChanged(base, draftSnapshot(base))).toBe(false);
    const a = { ...base, occurredAt: new Date(1000) };
    expect(draftChanged(a, { ...a, occurredAt: new Date(1000) })).toBe(false);
  });
  it.each([
    ["amountText", "5"],
    ["name", "x"],
    ["categoryTouched", true],
    ["categoryId", "c"],
    ["payerMemberId", "m"],
    ["occurredAt", new Date(2000)],
    ["photoUri", "file://a"],
    ["voiceText", "ăn"],
  ])("is true when %s differs", (key, value) => {
    expect(draftChanged(base, { ...base, [key]: value })).toBe(true);
  });

  const BILL = {
    amount: 4235,
    currency: "USD",
    shop: "Diner",
    date: null,
    category: null,
    uncertain: [],
    items: [{ name: "Burger", amount: 1500 }],
    service_fee: 485,
    tax: null,
    discount: null,
    other_currency: null,
  };

  it("#903 AC1: applyBill writes minor units as text in the group currency", () => {
    useAddExpenseDraft.getState().applyBill("file:///b.jpg", BILL, null, { minorDigits: 2 });
    const d = useAddExpenseDraft.getState();
    expect([d.amountText, d.amountVnd]).toEqual(["42,35", 4235]);
    expect(d.items?.items[0].amount).toBe(1500);
    expect(d.items?.serviceFee).toBe(485);
  });

  it("#903 AC2: a question clears the amount and the items, marks it to check, and typing clears it", () => {
    const s = useAddExpenseDraft.getState();
    s.setField("amountText", "5");
    s.applyBill(
      "file:///b.jpg",
      { ...BILL, amount: null, items: [], other_currency: "THB" },
      null,
      { minorDigits: 2 },
      "Q?",
    );
    let d = useAddExpenseDraft.getState();
    expect([d.billQuestion, d.amountText, d.amountVnd, d.items, d.toCheck]).toEqual(["Q?", "", null, null, ["amount"]]);
    d.setField("amountText", "12,5");
    d = useAddExpenseDraft.getState();
    expect([d.billQuestion, d.toCheck]).toEqual([null, []]);
  });
});
