import { createGroupExpenseRepository, createGroupRepository } from "@/db/repositories";
import { transactions } from "@/db/schema";
import type { AnyDb } from "@/db/seed";
import { openTestDb } from "@/db/testing/testDb";
import { catId } from "@/testing/repoTestUtils";
import { formatMoney } from "@/lib/money";

import { parseSpokenExpense } from "../parseSpokenExpense";
import { submitVoiceExpense } from "../submitVoiceExpense";
import { buildVoicePreview } from "../voicePreview";

jest.setTimeout(20000);

const USD = { code: "USD", minorDigits: 2 };
const JPY = { code: "JPY", minorDigits: 0 };
const categories = [
  { id: catId("Ăn uống"), name: "Ăn uống", type: "expense" },
  { id: catId("Di chuyển"), name: "Di chuyển", type: "expense" },
  { id: catId("Khác"), name: "Khác", type: "expense" },
];
const members = [
  { id: "m-me", name: "Tôi", isMe: true },
  { id: "m-an", name: "An", isMe: false },
  { id: "m-binh", name: "Bình", isMe: false },
];

describe("AC1: Voice parses in the group currency", () => {
  it("'An trả taxi 12,5' in USD → 1250, payer An, name Taxi", () => {
    const p = parseSpokenExpense("An trả taxi 12,5", { categories, members, currency: USD });
    expect(p).toMatchObject({ amount: 1250, currency: "USD", otherCurrency: null, note: "Taxi" });
    expect(p.payer).toMatchObject({ memberId: "m-an", name: "An" });
  });

  it("the preview amount renders 12,50 USD", () => {
    const p = buildVoicePreview("An trả taxi 12,5", { categories, members, groupName: "Bangkok", currency: USD });
    expect(formatMoney(p.amount as number, USD)).toBe("12,50 USD");
    expect(p.question).toBeNull();
  });

  it("a VND group keeps VND rules", () => {
    const p = parseSpokenExpense("phở 50k", { categories, members });
    expect(p).toMatchObject({ amount: 50_000, currency: "VND", otherCurrency: null });
  });

  it("a JPY group reads 'ramen 2k' as 2000 and '2 người' is not money", () => {
    expect(parseSpokenExpense("ramen 2k", { categories, members, currency: JPY }).amount).toBe(2000);
    expect(parseSpokenExpense("ramen 1500", { categories, members, currency: JPY }).amount).toBe(1500);
    expect(parseSpokenExpense("ramen 1500 chia 2 người", { categories, members, currency: JPY }).amount).toBe(1500);
  });
});

describe("AC3: another currency asks the question and keeps the rest", () => {
  it.each([
    ["lẩu 800k", "VND"],
    ["lẩu 20 euro", "EUR"],
  ])("%s in USD → question, no amount", (text, other) => {
    const p = buildVoicePreview(text, { categories, members, groupName: "Bangkok", currency: USD });
    expect(p.amount).toBeNull();
    expect(p.otherCurrency).toBe(other);
    expect(p.question).toBe("Nhóm Bangkok dùng USD. Khoản này hết bao nhiêu USD?");
    expect(p.name).toBe("Lẩu");
    expect(p.category?.name).toBe("Ăn uống");
    expect(p.split.count).toBe(3);
  });

  it("answering by editing the sentence gives the USD amount with the same name", () => {
    const p = buildVoicePreview("lẩu 25", { categories, members, groupName: "Bangkok", currency: USD });
    expect(p).toMatchObject({ amount: 2500, otherCurrency: null, name: "Lẩu" });
  });
});

async function setup() {
  const { db } = openTestDb();
  const groups = createGroupRepository(db as unknown as AnyDb);
  const g = await groups.createGroup({ name: "Bangkok", currency: "USD", members: ["An", "Bình"] });
  const full = await groups.getGroup(g.id);
  const ms = full.members.map((m) => ({ id: m.id, name: m.displayName, isMe: m.isMe }));
  const repo = createGroupExpenseRepository(db as unknown as AnyDb);
  const rows = async () => ((db as any).select().from(transactions).all() as any[]).filter((r) => !r.deleted_at);
  return { groupId: g.id, ms, repo, rows };
}

const submit = async (text: string, parseTextFn = jest.fn(), aiAvailable = true) => {
  const s = await setup();
  const preview = buildVoicePreview(text, { categories, members: s.ms, groupName: "Bangkok", currency: USD });
  const r = await submitVoiceExpense({
    text,
    preview,
    groupId: s.groupId,
    members: s.ms,
    categories,
    groupExpenses: s.repo,
    aiAvailable,
    parseTextFn,
    decimals: 2,
  });
  return { r, s, parseTextFn };
};

describe("submitVoiceExpense in a USD group", () => {
  it("AC1: saves 1250 cents USD paid by An; the AI is not called", async () => {
    const { r, s, parseTextFn } = await submit("An trả taxi 12,5");
    expect(r.ok).toBe(true);
    const [row] = await s.rows();
    expect([row.amount, row.currency, row.paid_by_member_id]).toEqual([
      1250,
      "USD",
      s.ms.find((m) => m.name === "An")?.id,
    ]);
    expect(parseTextFn).not.toHaveBeenCalled();
  });

  it("AC3: another currency saves nothing", async () => {
    const { r, s } = await submit("lẩu 20 euro");
    expect(r).toEqual({ ok: false, error: "other_currency", code: "EUR" });
    expect(await s.rows()).toHaveLength(0);
  });

  it("AC3: the AI answers other_currency → nothing saved; the request carries currency and decimals", async () => {
    const parseTextFn = jest.fn(async () => ({
      amount: null,
      note: null,
      category: null,
      payer: null,
      other_currency: "EUR",
    }));
    const { r, s } = await submit("lẩu hai mươi", parseTextFn);
    expect(r).toEqual({ ok: false, error: "other_currency", code: "EUR" });
    expect(parseTextFn).toHaveBeenCalledWith(expect.any(String), expect.any(Array), expect.any(Array), {
      currency: "USD",
      decimals: 2,
    });
    expect(await s.rows()).toHaveLength(0);
  });

  it("AC4: AI failure keeps the rules' USD amount and category Khác", async () => {
    const { r, s } = await submit(
      "quà lưu niệm 12,5",
      jest.fn(async () => Promise.reject(new Error("offline"))),
    );
    expect(r.ok).toBe(true);
    const [row] = await s.rows();
    expect([row.amount, row.currency]).toEqual([1250, "USD"]);
    expect(row.category_id).toBe(catId("Khác"));
  });
});
