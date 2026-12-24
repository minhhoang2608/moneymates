import { convertDayTotals, type DayTotalRow } from "../dayTotals";

const row = (group_id: string, currency: string, my_share: number, occurred_at: string): DayTotalRow => ({
  type: "expense",
  amount: my_share * 2,
  currency,
  group_id,
  occurred_at,
  my_share,
});

describe("convertDayTotals (#898)", () => {
  const day = "2026-11-22T05:00:00Z";
  it("adds a converted USD share to the VND share", () => {
    const t = convertDayTotals([row("a", "VND", 500_000, day), row("u", "USD", 1000, day)], {
      a: null,
      u: 260_000_000,
    });
    expect(t.get("2026-11-22")).toBe(760_000);
  });
  it("leaves out a foreign group without a rate", () => {
    const t = convertDayTotals([row("a", "VND", 500_000, day), row("u", "USD", 12_000, day)], { u: null });
    expect(t.get("2026-11-22")).toBe(500_000);
  });
  it("keeps VND-only totals unchanged", () => {
    const t = convertDayTotals([row("a", "VND", 100, day), row("b", "VND", 50, day)], {});
    expect(t.get("2026-11-22")).toBe(150);
  });
});
