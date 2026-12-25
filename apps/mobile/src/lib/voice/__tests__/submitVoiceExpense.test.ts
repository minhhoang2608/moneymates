import { createGroupExpenseRepository, createGroupRepository, createTransactionRepository } from "@/db/repositories";
import { expenseShares, transactions } from "@/db/schema";
import type { AnyDb } from "@/db/seed";
import { openTestDb } from "@/db/testing/testDb";
import { catId } from "@/testing/repoTestUtils";
import { eq } from "drizzle-orm";

import type { AiParseResult } from "../resolveVoiceEntry";
import { submitVoiceExpense } from "../submitVoiceExpense";
import { buildVoicePreview } from "../voicePreview";

jest.setTimeout(20000);

async function setupGroup() {
  const { db } = openTestDb();
  const groups = createGroupRepository(db as unknown as AnyDb);
  const g = await groups.createGroup({ name: "Nhóm", members: ["An", "Bình"] });
  const full = await groups.getGroup(g.id);
  const members = full.members.map((m) => ({ id: m.id, name: m.displayName, isMe: m.isMe }));
  const categories = [
    { id: catId("Ăn uống"), name: "Ăn uống", type: "expense" },
    { id: catId("Khác"), name: "Khác", type: "expense" },
  ];
  const repo = createGroupExpenseRepository(db as unknown as AnyDb);
  const rows = async () => (db as any).select().from(transactions).where(eq(transactions.group_id, g.id)).all();
  return { db, groupId: g.id, members, categories, repo, rows };
}

const base = async (text: string) => {
  const s = await setupGroup();
  const preview = buildVoicePreview(text, { categories: s.categories, members: s.members, groupName: "Nhóm" });
  return { s, preview };
};

describe("submitVoiceExpense", () => {
  it("AC3: all fields known → saved without calling the AI, shares sum to the amount, source voice", async () => {
    const { s, preview } = await base("ăn phở 50k");
    const parseTextFn = jest.fn();
    const r = await submitVoiceExpense({
      text: "ăn phở 50k",
      preview,
      groupId: s.groupId,
      members: s.members,
      categories: s.categories,
      groupExpenses: s.repo,
      aiAvailable: true,
      parseTextFn,
    });
    expect(r.ok).toBe(true);
    expect(parseTextFn).not.toHaveBeenCalled();
    const [row] = await s.rows();
    expect(row.amount).toBe(50_000);
    expect(row.source).toBe("voice");
    const shares = (s.db as any).select().from(expenseShares).where(eq(expenseShares.transaction_id, row.id)).all();
    expect(shares.reduce((a: number, x: any) => a + x.amount, 0)).toBe(50_000);
  });

  it("AC3: saves even when the AI never answers", async () => {
    const { s, preview } = await base("quà lưu niệm 50k");
    const r = await submitVoiceExpense({
      text: "quà lưu niệm 50k",
      preview,
      groupId: s.groupId,
      members: s.members,
      categories: s.categories,
      groupExpenses: s.repo,
      aiAvailable: true,
      parseTextFn: () => new Promise(() => undefined),
    });
    expect(r.ok).toBe(true);
    const [row] = await s.rows();
    expect(row.category_id).toBe(catId("Khác"));
  });

  it("AC3: unknown category is saved as Khác first, then patched from the AI", async () => {
    const { s, preview } = await base("quà lưu niệm 50k");
    const onPatched = jest.fn();
    const r = await submitVoiceExpense({
      text: "quà lưu niệm 50k",
      preview,
      groupId: s.groupId,
      members: s.members,
      categories: s.categories,
      groupExpenses: s.repo,
      aiAvailable: true,
      parseTextFn: async () => ({ amount: 50_000, note: null, category: "Ăn uống", payer: null }),
      onPatched,
    });
    expect(r.ok).toBe(true);
    await new Promise((res) => setTimeout(res, 50));
    const [row] = await s.rows();
    expect(row.category_id).toBe(catId("Ăn uống"));
    expect(onPatched).toHaveBeenCalledTimes(1);
  });

  it("a late AI answer does not overwrite an edit made after the save", async () => {
    const { s, preview } = await base("quà lưu niệm 50k");
    let answer: (v: AiParseResult) => void = () => undefined;
    const onPatched = jest.fn();
    const r = await submitVoiceExpense({
      text: "quà lưu niệm 50k",
      preview,
      groupId: s.groupId,
      members: s.members,
      categories: s.categories,
      groupExpenses: s.repo,
      aiAvailable: true,
      parseTextFn: () => new Promise((res) => (answer = res)),
      currentRow: createTransactionRepository(s.db as unknown as AnyDb).getById,
      onPatched,
    });
    if (!r.ok) throw new Error("not saved");
    await new Promise((res) => setTimeout(res, 5));
    await s.repo.updateGroupExpense(r.txnId, { note: "Quà cho mẹ" });
    answer({ amount: null, note: null, category: "Ăn uống", payer: null });
    await new Promise((res) => setTimeout(res, 50));
    const [row] = await s.rows();
    expect(row.category_id).toBe(catId("Khác"));
    expect(row.note).toBe("Quà cho mẹ");
    expect(onPatched).not.toHaveBeenCalled();
  });

  it.each(["rate_limited", "ai_unavailable", "timeout"])("AC3: AI error %s keeps the saved fields", async (code) => {
    const { s, preview } = await base("quà lưu niệm 50k");
    const r = await submitVoiceExpense({
      text: "quà lưu niệm 50k",
      preview,
      groupId: s.groupId,
      members: s.members,
      categories: s.categories,
      groupExpenses: s.repo,
      aiAvailable: true,
      parseTextFn: async () => {
        throw Object.assign(new Error(code), { code });
      },
    });
    expect(r.ok).toBe(true);
    await new Promise((res) => setTimeout(res, 50));
    const [row] = await s.rows();
    expect(row.category_id).toBe(catId("Khác"));
    expect(row.amount).toBe(50_000);
  });

  it("AC3: unknown amount with AI off → nothing saved", async () => {
    const { s, preview } = await base("ăn phở");
    const r = await submitVoiceExpense({
      text: "ăn phở",
      preview,
      groupId: s.groupId,
      members: s.members,
      categories: s.categories,
      groupExpenses: s.repo,
      aiAvailable: false,
      parseTextFn: jest.fn(),
    });
    expect(r).toEqual({ ok: false, error: "no_amount" });
    expect(await s.rows()).toHaveLength(0);
  });

  it("AC3: unknown amount with AI on → amount from the AI", async () => {
    const { s, preview } = await base("ăn phở");
    const r = await submitVoiceExpense({
      text: "ăn phở",
      preview,
      groupId: s.groupId,
      members: s.members,
      categories: s.categories,
      groupExpenses: s.repo,
      aiAvailable: true,
      parseTextFn: async () => ({ amount: 45_000, note: null, category: null, payer: null }),
    });
    expect(r.ok).toBe(true);
    expect((await s.rows())[0].amount).toBe(45_000);
  });
  it("#786: the initial save stores the name with a capital first letter", async () => {
    const { s, preview } = await base("ăn phở 50k");
    const r = await submitVoiceExpense({
      text: "ăn phở 50k",
      preview: { ...preview, name: "ăn sáng ở quán" },
      groupId: s.groupId,
      members: s.members,
      categories: s.categories,
      groupExpenses: s.repo,
      aiAvailable: false,
      parseTextFn: jest.fn(),
    });
    expect(r.ok).toBe(true);
    expect((await s.rows())[0].note).toBe("Ăn sáng ở quán");
  });

  it("#786: the name the AI patches in afterwards is capitalised too", async () => {
    const { s, preview } = await base("50k");
    const unknown = new Set(preview.unknown);
    unknown.add("name");
    const r = await submitVoiceExpense({
      text: "50k",
      preview: { ...preview, name: "", unknown, needsAi: true },
      groupId: s.groupId,
      members: s.members,
      categories: s.categories,
      groupExpenses: s.repo,
      aiAvailable: true,
      parseTextFn: async () => ({ amount: null, note: "tiền nước", category: null, payer: null }),
    });
    expect(r.ok).toBe(true);
    await new Promise((res) => setTimeout(res, 50));
    expect((await s.rows())[0].note).toBe("Tiền nước");
  });

  async function patchedName(aiNote: string) {
    const { s, preview } = await base("50k");
    const unknown = new Set(preview.unknown);
    unknown.add("name");
    const r = await submitVoiceExpense({
      text: "50k",
      preview: { ...preview, name: "", unknown, needsAi: true },
      groupId: s.groupId,
      members: s.members,
      categories: s.categories,
      groupExpenses: s.repo,
      aiAvailable: true,
      parseTextFn: async () => ({ amount: null, note: aiNote, category: null, payer: null }),
    });
    expect(r.ok).toBe(true);
    await new Promise((res) => setTimeout(res, 50));
    return (await s.rows())[0].note;
  }

  it("#839: an AI note with hết is stored without it", async () => {
    expect(await patchedName("hết tiền nước")).toBe("Tiền nước");
  });

  it("#839: an AI note that is only hết does not overwrite the name", async () => {
    expect(await patchedName("hết")).not.toMatch(/hết/i);
  });

  describe("#1020: an unsure payer is never saved as me", () => {
    const text = "An đã kịp trả 800k taxi";
    const run = async (aiAvailable: boolean, parseTextFn: jest.Mock) => {
      const { s, preview } = await base(text);
      expect(preview.unknown.has("payer")).toBe(true);
      const r = await submitVoiceExpense({
        text,
        preview,
        groupId: s.groupId,
        members: s.members,
        categories: s.categories,
        groupExpenses: s.repo,
        aiAvailable,
        parseTextFn,
      });
      return { s, r };
    };

    it("saves nothing when the AI is unavailable", async () => {
      const { s, r } = await run(false, jest.fn());
      expect(r).toEqual({ ok: false, error: "no_payer" });
      expect(await s.rows()).toHaveLength(0);
    });

    it("saves nothing when the AI names no payer", async () => {
      const { s, r } = await run(true, jest.fn().mockResolvedValue({ amount: 800_000, payer: null }));
      expect(r).toEqual({ ok: false, error: "no_payer" });
      expect(await s.rows()).toHaveLength(0);
    });

    it("saves with the AI's payer", async () => {
      const { s, r } = await run(true, jest.fn().mockResolvedValue({ amount: 800_000, payer: "An", category: "Khác" }));
      expect(r.ok).toBe(true);
      const [row] = await s.rows();
      expect(row.paid_by_member_id).toBe(s.members.find((m) => m.name === "An")!.id);
    });
  });
});
