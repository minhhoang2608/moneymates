import {
  computeBalances,
  describeDeleteImpact,
  describeEditImpact,
  impactMessage,
  type GroupExpense,
  type GroupState,
} from "..";

const members = [
  { id: "me", name: "Tôi", isMe: true },
  { id: "an", name: "An" },
  { id: "binh", name: "Bình" },
  { id: "chi", name: "Chi" },
];
const hotel = {
  id: "hotel",
  paidBy: "me",
  amount: 2400000,
  shares: { me: 600000, an: 600000, binh: 600000, chi: 600000 },
};
const anPaid = { id: "x", paidBy: "an", amount: 900000, shares: { an: 450000, binh: 450000 } };
const anPays = { from: "an", to: "me", amount: 150000, paidAt: "2026-11-21T00:00:00Z" };
const state = (over: Partial<GroupState> = {}): GroupState => ({
  members,
  expenses: [hotel, anPaid],
  payments: [anPays],
  ...over,
});

describe("describeDeleteImpact", () => {
  it("delete flips An's balance after a payment", () => {
    const r = describeDeleteImpact("hotel", state());
    const an = r.impacts.find((i) => i.memberId === "an")!;
    expect(an).toEqual({
      memberId: "an",
      paidByMember: 150000,
      oldBalance: 0,
      newBalance: 600000,
      directionChanged: true,
    });
    expect(r.warnings.map((w) => w.memberId)).toEqual(["an"]);
    expect(impactMessage("An", an, "delete")).toBe(
      "An đã trả bạn 150.000đ. Sau khi xoá, bạn sẽ cần trả lại An 600.000đ.",
    );
  });

  it("delete that changes no direction returns no warning", () => {
    expect(describeDeleteImpact("x", state({ payments: [] })).warnings).toEqual([]);
    // nobody paid: direction flips for Bình but no payment was made
    expect(describeDeleteImpact("hotel", state({ payments: [] })).warnings).toEqual([]);
    // An paid nothing in this scenario, so no warning even though the direction flips
    expect(describeDeleteImpact("hotel", state({ payments: [], expenses: [hotel] })).warnings).toEqual([]);
  });

  it("mirror message when I paid the member", () => {
    const s = state({ payments: [{ from: "me", to: "binh", amount: 100000, paidAt: "2026-11-21T00:00:00Z" }] });
    // binh: -600000 -> owes me; wait, binh also owes 450000 to an
    const r = describeDeleteImpact("x", s);
    const m = r.impacts.find((i) => i.memberId === "binh")!;
    expect(m.paidByMember).toBe(100000);
    expect(impactMessage("Bình", { ...m, newBalance: -50000 }, "delete")).toBe(
      "Bạn đã trả Bình 100.000đ. Sau khi xoá, Bình sẽ cần trả lại bạn 50.000đ.",
    );
  });

  it("edit amount uses the same rules", () => {
    const edited: GroupExpense = {
      paidBy: "me",
      amount: 1200000,
      shares: { me: 300000, an: 300000, binh: 300000, chi: 300000 },
    };
    const r = describeEditImpact("hotel", edited, state());
    const an = r.impacts.find((i) => i.memberId === "an")!;
    expect(an.newBalance).toBe(450000 + 150000 - 300000);
    expect(an.directionChanged).toBe(true);
    expect(impactMessage("An", an, "edit")).toContain("Sau khi sửa");
  });

  it("rejects floats and unknown ids", () => {
    const bad = { ...hotel, amount: 1.5 };
    expect(() => describeEditImpact("hotel", bad, state())).toThrow(RangeError);
    expect(() => describeDeleteImpact("nope", state())).toThrow(RangeError);
  });

  it("property: balances stay zero-sum integers", () => {
    let seed = 7;
    const rnd = (n: number) => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed % n;
    };
    for (let i = 0; i < 100; i++) {
      const expenses = Array.from({ length: 1 + rnd(5) }, (_, k) => {
        const amount = (1 + rnd(50)) * 4000;
        const share = amount / 4;
        const e: GroupExpense & { id: string } = {
          id: `e${k}`,
          paidBy: members[rnd(4)].id,
          amount,
          shares: { me: share, an: share, binh: share, chi: share },
        };
        return e;
      });
      const s = { members, expenses, payments: [] };
      const bal = computeBalances(s);
      const target = expenses[rnd(expenses.length)].id;
      const r = describeDeleteImpact(target, s);
      for (const m of r.impacts) {
        expect(Number.isSafeInteger(m.newBalance)).toBe(true);
        expect(Number.isSafeInteger(m.oldBalance)).toBe(true);
      }
      expect(bal.reduce((a, b) => a + b.balance, 0)).toBe(0);
    }
  });
});
