import type { GroupSettlementSummary } from "../../../db/repositories/settlementRepository";
import { decodeTlv, hasValidCrc, parseVietQr } from "../../vietqr";
import { buildSummary } from "../buildSummary";

const members = [
  { id: "me", displayName: "Tôi", isMe: true },
  { id: "an", displayName: "An", isMe: false },
  { id: "binh", displayName: "Bình", isMe: false },
  { id: "chi", displayName: "Chi", isMe: false },
];
const account = {
  bank_bin: "970436",
  bank_name: "Vietcombank",
  account_no: "0123456789",
  account_name: "NGUYEN VAN TOI",
  deleted_at: null,
};

function item(memberId: string, direction: "pay_to_me" | "pay_from_me", total: number, paid: number) {
  const remaining = total - paid;
  return {
    from: direction === "pay_to_me" ? memberId : "me",
    to: direction === "pay_to_me" ? "me" : memberId,
    amount: remaining,
    memberId,
    direction,
    totalAmount: total,
    paidAmount: paid,
    remaining,
    fullyPaid: remaining === 0,
  } as const;
}

function row(memberId: string, paid: number, owed: number, remaining: number, fullyPaid = false) {
  return { memberId, isMe: memberId === "me", paid, owed, balance: paid - owed, remaining, fullyPaid };
}

// Tôi paid 2.400.000, 4 people share 600.000 each.
function dalat(binhPaid = 0): GroupSettlementSummary {
  return {
    rows: [
      row("me", 2_400_000, 600_000, 1_800_000),
      row("an", 0, 600_000, 0, true),
      row("binh", 0, 600_000, 550_000 - binhPaid),
      row("chi", 0, 600_000, 600_000),
    ],
    items: [
      item("an", "pay_to_me", 600_000, 600_000),
      item("binh", "pay_to_me", 550_000, binhPaid),
      item("chi", "pay_to_me", 600_000, 0),
    ],
  };
}

const base = { groupName: "Đà Lạt", members, account, meLabel: "Tôi" };

describe("buildSummary", () => {
  it("Đà Lạt 4 people 2.400.000đ: Bình to_send 550.000đ, An paid", () => {
    const r = buildSummary({ ...base, summary: dalat() });
    expect(r.groupName).toBe("Đà Lạt");
    expect(r.totalSpent).toBe(2_400_000);
    expect(r.memberCount).toBe(4);
    expect(r.members.map((m) => m.share)).toEqual([600_000, 600_000, 600_000, 600_000]);
    expect(r.members[0]).toMatchObject({ isMe: true, status: "me" });
    expect(r.members[1]).toMatchObject({ name: "An", status: "paid", remaining: 0, paidAmount: 600_000 });
    expect(r.members[2]).toMatchObject({ name: "Bình", status: "to_send", remaining: 550_000 });
    expect(r.qr).toMatchObject({ accountNo: "0123456789", holder: "NGUYEN VAN TOI", bankName: "Vietcombank" });
    expect(r.missingAccount).toBe(false);
  });

  it("withQr:false drops QR, account number and holder", () => {
    const r = buildSummary({ ...base, summary: dalat(), withQr: false });
    expect(r.qr).toBeNull();
    const json = JSON.stringify(r);
    expect(json).not.toContain("0123456789");
    expect(json).not.toContain("NGUYEN VAN TOI");
    expect(r.missingAccount).toBe(false);
  });

  it.each([
    ["null account", null],
    ["deleted account", { ...account, deleted_at: "2026-01-01T00:00:00Z" }],
  ])("no receiving account (%s) → qr null + missingAccount", (_n, acc) => {
    const r = buildSummary({ ...base, summary: dalat(), account: acc });
    expect(r.qr).toBeNull();
    expect(r.missingAccount).toBe(true);
  });

  it("partial payment 300.000đ of 550.000đ → remaining 250.000đ", () => {
    const r = buildSummary({ ...base, summary: dalat(300_000) });
    expect(r.members[2]).toMatchObject({ paidAmount: 300_000, remaining: 250_000, status: "to_send" });
  });

  it("group QR has valid CRC and no amount tag", () => {
    const payload = buildSummary({ ...base, summary: dalat() }).qr!.payload;
    expect(hasValidCrc(payload)).toBe(true);
    const top = decodeTlv(payload);
    expect(top.ok && top.fields.has("54")).toBe(false);
    const parsed = parseVietQr(payload);
    expect(parsed.kind).toBe("vietqr");
    if (parsed.kind === "vietqr") {
      expect(parsed.account).toBe("0123456789");
      expect(parsed.amount ?? null).toBeNull();
      expect(parsed.message).toBe("Da Lat");
    }
  });

  it("member I owe is to_receive, zero balance is settled", () => {
    const summary: GroupSettlementSummary = {
      rows: [row("me", 0, 100_000, 100_000), row("an", 100_000, 100_000, 0), row("binh", 0, 0, 0)],
      items: [item("an", "pay_from_me", 100_000, 0)],
    };
    const r = buildSummary({ ...base, members: members.slice(0, 3), summary });
    expect(r.members[1]).toMatchObject({ status: "to_receive", remaining: 100_000 });
    expect(r.members[2]).toMatchObject({ status: "settled", remaining: 0, paidAmount: 0 });
  });

  it("throws on non-integer amounts", () => {
    const summary = dalat();
    summary.rows[1] = { ...summary.rows[1], owed: 1.5 };
    expect(() => buildSummary({ ...base, summary })).toThrow(RangeError);
  });
});

describe("buildSummary with fx (#887)", () => {
  const usd = { code: "USD", minorDigits: 2 } as never;
  const fxMembers = [
    { id: "me", displayName: "Tôi", isMe: true },
    { id: "binh", displayName: "Bình", isMe: false },
  ];
  const fxSummary: GroupSettlementSummary = {
    rows: [row("me", 7_100, 3_550, 3_550), row("binh", 0, 3_550, 3_550)],
    items: [item("binh", "pay_to_me", 3_550, 0)],
  };
  const fx = (paid = 0) => ({
    currency: usd,
    rateX10000: 260_000_000,
    vnd: [item("binh", "pay_to_me", 923_000, paid)],
  });

  it("Bình's remaining is 923.000đ with original 35,50 USD; rate text 1 USD = 26.000đ", () => {
    const r = buildSummary({ ...base, members: fxMembers, summary: fxSummary, fx: fx() });
    const binh = r.members.find((m) => m.memberId === "binh")!;
    expect(binh).toMatchObject({ status: "to_send", remaining: 923_000, originalLine: "35,50 USD" });
    expect(binh.shareVnd).toBe("≈ 923.000đ");
    expect(r.fx).toMatchObject({ totalText: "71,00 USD", totalVnd: "≈ 1.846.000đ", rate: "1 USD = 26.000đ" });
    expect(r.fx?.shareText).toBe("35,50 USD");
  });

  it("a partial payment keeps VND status and converts the remaining back", () => {
    const r = buildSummary({ ...base, members: fxMembers, summary: fxSummary, fx: fx(300_000) });
    const binh = r.members.find((m) => m.memberId === "binh")!;
    expect(binh).toMatchObject({ status: "to_send", paidAmount: 300_000, remaining: 623_000 });
    expect(binh.originalLine).toBe("23,96 USD");
  });

  it("unequal shares leave shareText null", () => {
    const s: GroupSettlementSummary = {
      rows: [row("me", 7_100, 5_000, 2_100), row("binh", 0, 2_100, 2_100)],
      items: [item("binh", "pay_to_me", 2_100, 0)],
    };
    expect(buildSummary({ ...base, members: fxMembers, summary: s, fx: fx() }).fx?.shareText).toBeNull();
  });

  it("without fx the output has no fx key", () => {
    const r = buildSummary({ ...base, summary: dalat() });
    expect("fx" in r).toBe(false);
    expect(r.members.every((m) => !("originalLine" in m))).toBe(true);
  });
});
