import { toVnd } from "../../money";
import { vndSettlement } from "../vndSettlement";

const USD = { minorDigits: 2 };
const members = [
  { id: "me", name: "Tôi", isMe: true },
  { id: "an", name: "An" },
  { id: "binh", name: "Bình" },
];
const run = (o: { expenses?: any[]; payments?: any[]; rate?: number | null; currency?: { minorDigits: number } }) =>
  vndSettlement({
    members,
    expenses: o.expenses ?? [],
    payments: o.payments ?? [],
    currency: o.currency ?? USD,
    rateX10000: o.rate === undefined ? 260_000_000 : o.rate,
  });
const items = (r: ReturnType<typeof run>) => (r.kind === "vnd" ? r.items : []);

describe("vndSettlement (#879)", () => {
  // Tôi paid 7100 cents split equally between 2 → Bình owes 3550.
  const binhOwes = [{ paidBy: "me", amount: 7100, shares: { me: 3550, binh: 3550 } }];

  it("AC1: Bình owes 3550 cents at 26.000 → 923.000đ pay_to_me", () => {
    const [i] = items(run({ expenses: binhOwes }));
    expect(i).toMatchObject({ memberId: "binh", direction: "pay_to_me", remaining: 923_000, totalAmount: 923_000 });
    expect(i.from).toBe("binh");
    expect(i.to).toBe("me");
  });

  it("AC1: debt is toVnd(total), not the sum of rounded lines", () => {
    const rate = 1_505_000; // 150,5đ
    const expenses = [
      { paidBy: "me", amount: 2, shares: { me: 1, binh: 1 } },
      { paidBy: "me", amount: 2, shares: { me: 1, binh: 1 } },
    ];
    const lines = toVnd(1, USD, rate) * 2;
    const [i] = items(run({ expenses, rate }));
    expect(i.remaining).toBe(toVnd(2, USD, rate));
    expect(i.remaining).not.toBe(lines);
  });

  it("AC2: partial and full payment", () => {
    const pay = (amount: number) => [{ from: "binh", to: "me", amount, paidAt: "t" }];
    const [part] = items(run({ expenses: binhOwes, payments: pay(500_000) }));
    expect(part).toMatchObject({ remaining: 423_000, paidAmount: 500_000, fullyPaid: false });
    const [full] = items(run({ expenses: binhOwes, payments: pay(923_000) }));
    expect(full).toMatchObject({ remaining: 0, fullyPaid: true, totalAmount: 923_000 });
  });

  it("AC3: I owe An 1000 cents → 260.000đ pay_from_me, partial 100.000đ", () => {
    const expenses = [{ paidBy: "an", amount: 2000, shares: { me: 1000, an: 1000 } }];
    const [i] = items(run({ expenses }));
    expect(i).toMatchObject({ direction: "pay_from_me", remaining: 260_000, from: "me", to: "an" });
    const [p] = items(run({ expenses, payments: [{ from: "me", to: "an", amount: 100_000, paidAt: "t" }] }));
    expect(p).toMatchObject({ remaining: 160_000, paidAmount: 100_000 });
  });

  it("AC4: no rate → no_rate", () => {
    expect(run({ expenses: binhOwes, rate: null })).toEqual({ kind: "no_rate" });
  });

  it("property: no payments → remaining === |toVnd(balance)|", () => {
    let seed = 7;
    const rnd = (n: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
    for (let k = 0; k < 50; k++) {
      const amount = 2 + rnd(100_000);
      const share = rnd(amount);
      const rate = 10_000 + rnd(300_000_000);
      const expenses = [{ paidBy: "me", amount, shares: { me: amount - share, an: share } }];
      const got = items(run({ expenses, rate })).find((i) => i.memberId === "an");
      expect(got?.remaining ?? 0).toBe(Math.abs(toVnd(share, USD, rate)));
    }
  });
});
