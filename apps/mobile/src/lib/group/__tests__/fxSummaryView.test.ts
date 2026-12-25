import { rateLockedBy, toFxSummaryView } from "../summaryView";
import type { VndSettlementItem } from "../../settlement";
import type { GroupSettlementSummary } from "../../../db/repositories/settlementRepository";
import { vndSettlement } from "../../settlement";
import { toVnd } from "../../money";

const USD = { code: "USD", name: "US dollar", minorDigits: 2 } as never;
const members = [
  { id: "me", displayName: "Hoàng", isMe: true },
  { id: "an", displayName: "An", isMe: false },
  { id: "binh", displayName: "Bình", isMe: false },
];
const RATE = 260_000_000;

function summaryOf(balances: Record<string, number>): GroupSettlementSummary {
  return {
    rows: members.map((m) => ({
      memberId: m.id,
      isMe: m.isMe,
      paid: 0,
      owed: 0,
      balance: balances[m.id] ?? 0,
      remaining: Math.abs(balances[m.id] ?? 0),
      fullyPaid: false,
    })),
    items: [],
  };
}
const item = (memberId: string, direction: VndSettlementItem["direction"], vnd: number): VndSettlementItem => ({
  from: direction === "pay_to_me" ? memberId : "me",
  to: direction === "pay_to_me" ? "me" : memberId,
  amount: vnd,
  memberId,
  direction,
  totalAmount: vnd,
  paidAmount: 0,
  remaining: vnd,
  fullyPaid: false,
});

describe("toFxSummaryView (#880)", () => {
  it("AC1: VND label with the original line below, no ≈ in the label", () => {
    const view = toFxSummaryView(
      members,
      summaryOf({ binh: -3550, an: 1000, me: 2550 }),
      [item("binh", "pay_to_me", 923_000), item("an", "pay_from_me", 260_000)],
      USD,
      RATE,
      "Tôi",
    );
    const [binh, an] = view.items;
    expect(binh.label).toBe("Bình trả Tôi 923.000đ");
    expect(binh.label).not.toContain("≈");
    expect(binh.originalLine).toBe("35,50 USD");
    expect(binh.hasQr).toBe(true);
    expect(an.label).toBe("Tôi trả An 260.000đ");
    expect(an.originalLine).toBe("10,00 USD");
    expect(an.iPay).toBe(true);
    expect(an.hasQr).toBe(false);
  });

  it("AC2: table cells are original amounts with a VND line", () => {
    const s = summaryOf({ binh: -3550 });
    s.rows[2] = { ...s.rows[2], paid: 26000, owed: 9500 };
    const view = toFxSummaryView(members, s, [], USD, RATE, "Tôi");
    const row = view.rows[2];
    expect(row.paid).toBe("260,00");
    expect(row.paidVnd).toBe("≈ 6.760.000");
    expect(row.owed).toBe("95,00");
    expect(row.owedVnd).toBe("≈ 2.470.000");
    expect(row.balance).toBe("−35,50");
    expect(row.balanceVnd).toBe("≈ −923.000");
  });

  it("AC3: the debt is toVnd of the whole balance, not the sum of the ≈ lines", () => {
    // 3 x 3,33 USD at 1 USD = 25.555,5đ: each line rounds on its own.
    const rate = 255_555_000;
    const total = 999;
    const result = vndSettlement({
      members: [
        { id: "me", name: "Tôi", isMe: true },
        { id: "an", name: "An" },
      ],
      expenses: [1, 2, 3].map(() => ({ paidBy: "me", amount: 333, shares: { an: 333 } })),
      payments: [],
      currency: USD,
      rateX10000: rate,
    });
    expect(result.kind).toBe("vnd");
    if (result.kind !== "vnd") return;
    const view = toFxSummaryView(members.slice(0, 2), summaryOf({ an: -total }), result.items, USD, rate, "Tôi");
    expect(result.items[0].remaining).toBe(toVnd(total, USD, rate));
    expect(view.toCollect).toBe(toVnd(total, USD, rate));
    expect(view.items[0].label).toContain(`${result.items[0].remaining}`.replace(/\B(?=(\d{3})+$)/g, "."));
  });
});

describe("remainingOriginal (#882)", () => {
  it("is the exact debt before payment and follows the VND remaining after a partial payment", () => {
    const s = summaryOf({ binh: -3550, me: 3550 });
    const fresh = toFxSummaryView(members, s, [item("binh", "pay_to_me", 923_000)], USD, RATE, "Tôi");
    expect(fresh.items[0].remainingOriginal).toBe("35,50 USD");
    const partly = { ...item("binh", "pay_to_me", 923_000), paidAmount: 500_000, remaining: 423_000 };
    const view = toFxSummaryView(members, s, [partly], USD, RATE, "Tôi");
    expect(view.items[0].remainingOriginal).toBe("16,27 USD");
    const done = { ...partly, paidAmount: 923_000, remaining: 0, fullyPaid: true };
    expect(toFxSummaryView(members, s, [done], USD, RATE, "Tôi").items[0].remainingOriginal).toBeUndefined();
  });
});

describe("toCollectOriginal (#971)", () => {
  const balances = { me: 666, an: -333, binh: -333 };
  const run = (items: VndSettlementItem[]) => toFxSummaryView(members, summaryOf(balances), items, USD, RATE, "Tôi");
  const paid = (it: VndSettlementItem, paidAmount: number): VndSettlementItem => ({
    ...it,
    paidAmount,
    remaining: it.totalAmount - paidAmount,
    fullyPaid: paidAmount >= it.totalAmount,
  });
  const an = item("an", "pay_to_me", 86_580);
  const binh = item("binh", "pay_to_me", 86_580);

  it("unpaid, fully paid, then undone", () => {
    expect(run([an, binh]).toCollect).toBe(173_160);
    expect(run([an, binh]).toCollectOriginal).toBe("6,66 USD");
    const v = run([paid(an, 86_580), binh]);
    expect(v.toCollect).toBe(86_580);
    expect(v.toCollectOriginal).toBe("3,33 USD");
    expect(run([an, binh]).toCollectOriginal).toBe("6,66 USD");
  });

  it("partial payment lowers both and matches the member lines", () => {
    const v = run([paid(an, 40_000), binh]);
    expect(v.toCollect).toBe(133_160);
    expect(v.toCollectOriginal).toBe("5,12 USD");
    expect(v.items.map((i) => i.remainingOriginal)).toEqual(["1,79 USD", "3,33 USD"]);
  });

  it("ignores items I pay", () => {
    const v = run([an, item("binh", "pay_from_me", 86_580)]);
    expect(v.toCollectOriginal).toBe("3,33 USD");
  });
});

describe("paid caption and original line (#1013)", () => {
  const balances = { me: 666, an: -333, binh: -333 };
  const run = (items: VndSettlementItem[]) => toFxSummaryView(members, summaryOf(balances), items, USD, RATE, "Tôi");

  it("partial payment: caption is VND only, originalLine is the remaining original", () => {
    const an = { ...item("an", "pay_to_me", 86_580), paidAmount: 50_000, remaining: 36_580 };
    const [row] = run([an]).items;
    expect(row.paidCaption).toBe("Đã trả 50.000đ");
    expect(row.originalLine).toBe("1,41 USD");
    expect(row.originalLine).toBe(row.remainingOriginal);
  });

  it("partial payment I make: no whole original next to the paid amount", () => {
    const an = { ...item("an", "pay_from_me", 86_580), paidAmount: 20_000, remaining: 66_580 };
    const [row] = run([an]).items;
    expect(row.paidCaption).toBe("Đã trả 20.000đ");
    expect(row.paidCaption).not.toContain("USD");
  });

  it("full payment keeps Đã trả dd/mm · whole original", () => {
    const an = { ...item("an", "pay_to_me", 86_580), paidAmount: 86_580, remaining: 0, fullyPaid: true };
    const last = new Map([["pay_to_me:an", { id: "p1", paid_at: "2026-03-05T10:00:00.000Z" }]]);
    const [row] = toFxSummaryView(members, summaryOf(balances), [an], USD, RATE, "Tôi", last).items;
    expect(row.paidCaption).toMatch(/^Đã trả \d{2}\/\d{2} · 3,33 USD$/);
  });
});

describe("rateLockedBy (#1013)", () => {
  const pay = (key: string, paid_at: string) => [key, { paid_at }] as const;
  it("names me when I paid, the member when they paid me, null without payments", () => {
    expect(rateLockedBy(new Map(), members, "Tôi")).toBeNull();
    expect(rateLockedBy(new Map([pay("pay_from_me:an", "2026-03-01")]), members, "Tôi")).toBe("Tôi");
    expect(rateLockedBy(new Map([pay("pay_to_me:an", "2026-03-01")]), members, "Tôi")).toBe("An");
  });
  it("uses the earliest payment", () => {
    const map = new Map([pay("pay_to_me:an", "2026-03-02"), pay("pay_from_me:binh", "2026-03-01")]);
    expect(rateLockedBy(map, members, "Tôi")).toBe("Tôi");
  });
});
