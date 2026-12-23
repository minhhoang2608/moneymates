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
});
