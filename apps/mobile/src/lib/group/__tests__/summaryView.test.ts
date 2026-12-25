import { formatSigned, toSummaryView, toCollectTotal } from "../summaryView";

const members = [
  { id: "me", displayName: "Hoàng", isMe: true },
  { id: "an", displayName: "An", isMe: false },
  { id: "binh", displayName: "Bình", isMe: false },
];

describe("formatSigned", () => {
  it("signs amounts", () => {
    expect(formatSigned(500000)).toBe("+500.000đ");
    expect(formatSigned(-400000)).toBe("−400.000đ");
    expect(formatSigned(0)).toBe("0đ");
  });
});

describe("toSummaryView", () => {
  it("builds rows, items and the to-collect total", () => {
    const v = toSummaryView(
      members,
      {
        rows: [
          {
            memberId: "me",
            isMe: true,
            paid: 900000,
            owed: 400000,
            balance: 500000,
            remaining: 500000,
            fullyPaid: false,
          },
          { memberId: "an", isMe: false, paid: 0, owed: 400000, balance: -400000, remaining: 400000, fullyPaid: false },
          {
            memberId: "binh",
            isMe: false,
            paid: 0,
            owed: 100000,
            balance: 100000,
            remaining: 100000,
            fullyPaid: false,
          },
        ],
        items: [
          {
            from: "an",
            to: "me",
            amount: 400000,
            memberId: "an",
            direction: "pay_to_me",
            totalAmount: 700000,
            paidAmount: 300000,
            remaining: 400000,
            fullyPaid: false,
          },
          {
            from: "me",
            to: "binh",
            amount: 100000,
            memberId: "binh",
            direction: "pay_from_me",
            totalAmount: 100000,
            paidAmount: 0,
            remaining: 100000,
            fullyPaid: false,
          },
        ],
      },
      "Tôi",
      new Map([["pay_to_me:an", { id: "p2", paid_at: "2026-12-21T18:00:00.000Z" }]]),
    );
    expect(v.rows.map((r) => r.tone)).toEqual(["positive", "negative", "positive"]);
    expect(v.rows[0].name).toBe("Tôi");
    expect(v.items).toEqual([
      {
        memberId: "an",
        label: "An trả Tôi 400.000đ",
        amount: 400000,
        hasQr: true,
        name: "An",
        iPay: false,
        fullyPaid: false,
        paidCaption: "Đã trả 300.000đ",
        lastPaymentId: "p2",
      },
      {
        memberId: "binh",
        label: "Tôi trả Bình 100.000đ",
        amount: 100000,
        hasQr: false,
        name: "Bình",
        iPay: true,
        fullyPaid: false,
        paidCaption: null,
        lastPaymentId: null,
      },
    ]);
    expect(v.toCollect).toBe(400000);
  });

  it("keeps a cleared row with the total paid and the date in Vietnam time", () => {
    const item = {
      from: "an",
      to: "me",
      amount: 0,
      memberId: "an",
      direction: "pay_to_me" as const,
      totalAmount: 150000,
      paidAmount: 150000,
      remaining: 0,
      fullyPaid: true,
    };
    const latest = new Map([["pay_to_me:an", { id: "p1", paid_at: "2026-12-21T18:00:00.000Z" }]]);
    const v = toSummaryView(members, { rows: [], items: [item] }, "Tôi", latest);
    expect(v.items[0]).toMatchObject({
      label: "An trả Tôi 150.000đ",
      amount: 0,
      hasQr: false,
      fullyPaid: true,
      paidCaption: "Đã trả 22/12",
      lastPaymentId: "p1",
    });
    expect(v.toCollect).toBe(0);
  });
});

describe("toCollectTotal", () => {
  const item = (to: string, remaining: number) => ({ to, remaining }) as never;
  it("adds what is still to come to me and ignores what I pay", () => {
    expect(toCollectTotal({ items: [item("me", 300), item("me", 100), item("an", 999)] }, "me")).toBe(400);
  });
  it("is 0 without items or without me", () => {
    expect(toCollectTotal({ items: [] }, "me")).toBe(0);
    expect(toCollectTotal({ items: [item("me", 5)] }, undefined)).toBe(0);
  });
});

describe("in a USD group (#874)", () => {
  const usd = { code: "USD", nameVi: "Đô la Mỹ", minorDigits: 2 } as const;
  it("formats signed balances in the currency", () => {
    expect(formatSigned(666, usd)).toBe("+6,66 USD");
    expect(formatSigned(-333, usd)).toBe("−3,33 USD");
    expect(formatSigned(0, usd)).toBe("0,00 USD");
  });
});

describe("toSummaryView bareCells (#972)", () => {
  const usd = { code: "USD", nameVi: "Đô la Mỹ", minorDigits: 2 as const };
  const summary = {
    rows: [
      { memberId: "me", isMe: true, paid: 1000, owed: 835, balance: 165, remaining: 165, fullyPaid: false },
      { memberId: "an", isMe: false, paid: 0, owed: 15, balance: -15, remaining: 15, fullyPaid: false },
      { memberId: "binh", isMe: false, paid: 0, owed: 0, balance: 0, remaining: 0, fullyPaid: true },
    ],
    items: [],
  } as unknown as Parameters<typeof toSummaryView>[1];
  it("drops the currency suffix from the row cells only when asked", () => {
    const bare = toSummaryView(members, summary, "Tôi", undefined, usd, { bareCells: true });
    expect(bare.rows.map((r) => [r.paid, r.owed, r.balance])).toEqual([
      ["10,00", "8,35", "+1,65"],
      ["0,00", "0,15", "−0,15"],
      ["0,00", "0,00", "0,00"],
    ]);
    const plain = toSummaryView(members, summary, "Tôi", undefined, usd);
    expect(plain.rows[0].paid).toBe("10,00 USD");
  });
});
