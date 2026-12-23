import { EQUAL_SPLIT } from "@/lib/group/splitForm";
import { useAddExpenseDraft } from "../addExpenseDraft";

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
