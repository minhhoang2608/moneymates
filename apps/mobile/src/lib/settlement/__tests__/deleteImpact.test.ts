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
      paidToMe: 150000,
      paidByMe: 0,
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

  it("mirror message when I paid the member and they end up owing me", () => {
    // An paid 300000 for An + me; I paid An 150000 back, so An is settled. Deleting it leaves An owing me.
    const lunch = { id: "l", paidBy: "an", amount: 300000, shares: { an: 150000, me: 150000 } };
    const s = state({
      expenses: [lunch],
      payments: [{ from: "me", to: "an", amount: 150000, paidAt: "2026-11-21T00:00:00Z" }],
    });
    const r = describeDeleteImpact("l", s);
    const an = r.impacts.find((i) => i.memberId === "an")!;
    expect(an.newBalance).toBe(-150000);
    expect(r.warnings.map((w) => w.memberId)).toEqual(["an"]);
    expect(impactMessage("An", an, "delete")).toBe(
      "Bạn đã trả An 150.000đ. Sau khi xoá, An sẽ cần trả lại bạn 150.000đ.",
    );
  });

  it("pay_from_me with newBalance > 0 does not say the member paid me", () => {
    const s = state({
      expenses: [hotel, anPaid],
      payments: [{ from: "me", to: "an", amount: 100000, paidAt: "2026-11-21T00:00:00Z" }],
    });
    const r = describeDeleteImpact("hotel", s);
    const an = r.impacts.find((i) => i.memberId === "an")!;
    expect(an.paidByMe).toBe(100000);
    expect(an.paidToMe).toBe(0);
    expect(an.newBalance).toBeGreaterThan(0);
    expect(an.directionChanged).toBe(true);
    expect(r.warnings.map((w) => w.memberId)).toContain("an");
    expect(impactMessage("An", an, "delete")).toBe(
      `Bạn đã trả An 100.000đ. Sau khi xoá, bạn sẽ cần trả lại An ${an.newBalance.toLocaleString("vi-VN")}đ.`,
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

  describe("edit warnings (#689)", () => {
    const edited = (amount: number): GroupExpense => {
      const share = amount / 4;
      return { paidBy: "me", amount, shares: { me: share, an: share, binh: share, chi: share } };
    };
    // An owes 600.000 for the hotel and has paid 150.000 of it.
    const partlyPaid = state({ expenses: [hotel] });
    const messages = (e: GroupExpense, s = partlyPaid) =>
      describeEditImpact("hotel", e, s).warnings.map((w) => [w.memberId, impactMessage("An", w, "edit")]);

    it.each([
      [400_000, "bạn sẽ cần trả lại An 50.000đ"],
      [600_000, "bạn và An không còn nợ nhau"],
      [2_000_000, "An sẽ cần trả bạn thêm 350.000đ"],
      [3_200_000, "An sẽ cần trả bạn thêm 650.000đ"],
    ])("An paid me, new amount %i", (amount, after) => {
      expect(messages(edited(amount))).toEqual([["an", `An đã trả bạn 150.000đ. Sau khi sửa, ${after}.`]]);
    });

    it.each([
      [600_000, "bạn sẽ cần trả An thêm 150.000đ"],
      [300_000, "bạn và An không còn nợ nhau"],
      [200_000, "An sẽ cần trả lại bạn 50.000đ"],
    ])("I paid An, new amount %i", (amount, after) => {
      const lunch = { id: "hotel", paidBy: "an", amount: 400_000, shares: { an: 200_000, me: 200_000 } };
      const s = state({
        expenses: [lunch],
        payments: [{ from: "me", to: "an", amount: 150_000, paidAt: "2026-11-21T00:00:00Z" }],
      });
      const e = { paidBy: "an", amount, shares: { an: amount / 2, me: amount / 2 } };
      expect(messages(e, s)).toEqual([["an", `Bạn đã trả An 150.000đ. Sau khi sửa, ${after}.`]]);
    });

    it("nothing to say when no paid member's balance changes", () => {
      expect(messages(edited(2_400_000))).toEqual([]);
      expect(messages(edited(400_000), state({ expenses: [hotel], payments: [] }))).toEqual([]);
      expect(messages(edited(400_000), state({ expenses: [hotel], payments: [{ ...anPays, paidAt: null }] }))).toEqual(
        [],
      );
      // Only Bình and Chi change, and they have not paid.
      const shifted = { ...hotel, shares: { ...hotel.shares, binh: 700_000, chi: 500_000 } };
      expect(messages(shifted)).toEqual([]);
    });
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
      const payments = Array.from({ length: rnd(4) }, () => {
        const other = members[1 + rnd(3)].id;
        const amount = (1 + rnd(20)) * 1000;
        return rnd(2)
          ? { from: other, to: "me", amount, paidAt: "2026-11-21T00:00:00Z" }
          : { from: "me", to: other, amount, paidAt: "2026-11-21T00:00:00Z" };
      });
      const s = { members, expenses, payments };
      const bal = computeBalances(s);
      const target = expenses[rnd(expenses.length)].id;
      const r = describeDeleteImpact(target, s);
      for (const m of r.impacts) {
        expect(Number.isSafeInteger(m.newBalance)).toBe(true);
        expect(Number.isSafeInteger(m.oldBalance)).toBe(true);
      }
      expect(bal.reduce((a, b) => a + b.balance, 0)).toBe(0);
      const after = computeBalances({ ...s, expenses: expenses.filter((e) => e.id !== target) });
      expect(after.reduce((a, b) => a + b.balance, 0)).toBe(0);
      for (const m of r.impacts) {
        expect(Number.isSafeInteger(m.paidByMember)).toBe(true);
        expect(m.newBalance).toBe(after.find((b) => b.memberId === m.memberId)!.balance);
      }
    }
  });
});
