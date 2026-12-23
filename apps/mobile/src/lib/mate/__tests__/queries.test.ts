import { setApiAdapter } from "@/api/adapter";
import { ApiError } from "@/api/errors";
import { askMate, MATE_QUERY_TYPES } from "@/api/mate";
import {
  createCategoryRepository,
  createGroupExpenseRepository,
  createGroupRepository,
  createSettlementRepository,
  createTransactionRepository,
} from "@/db/repositories";
import { transactions } from "@/db/schema";
import { buildPerfDataset } from "@/db/perf/perfDataset";
import { seedPerfData } from "@/db/perf/seedPerfData";
import type { AnyDb } from "@/db/seed";
import { openTestDb } from "@/db/testing/testDb";
import { toSummaryView } from "@/lib/group/summaryView";
import { PERF_TARGET_MS } from "@/lib/perf/targets";

import answers from "../__fixtures__/answers.json";
import { createMateExpense, type MateReply } from "..";

const NOW = new Date(2026, 11, 23, 19, 30);
const post = jest.fn<Promise<unknown>, [string, unknown]>();
afterAll(() => setApiAdapter(null));
beforeEach(() => {
  post.mockReset().mockRejectedValue(new Error("the AI must not be called"));
  setApiAdapter({ post, get: jest.fn(), postMultipart: jest.fn() } as never);
});

function world() {
  const db = openTestDb().db as unknown as AnyDb;
  const repos = {
    transactions: createTransactionRepository(db),
    groups: createGroupRepository(db),
    groupExpenses: createGroupExpenseRepository(db),
    categories: createCategoryRepository(db),
    settlements: createSettlementRepository(db),
  };
  const s = { selected: null as string | null, picked: null as string | null, online: true };
  const calls = { createGroup: jest.fn(), openManual: jest.fn(), onSaved: jest.fn() };
  const mate = createMateExpense({
    repos,
    now: () => NOW,
    isOnline: () => s.online,
    askAi: askMate,
    currentGroupId: async () => s.selected,
    selectGroup: async (id) => {
      s.selected = id;
    },
    pickGroup: async () => s.picked,
    ...calls,
  });
  return { db, repos, s, calls, mate };
}

/**
 * Đà Lạt: 6.000.000đ in 6 expenses. An owes me 950.000đ and Bình 550.000đ, Chi is even after a payment.
 * Long An: Dũng paid 300.000đ for both of us, so I owe 150.000đ.
 */
async function trips() {
  const w = world();
  const cats = await w.repos.categories.listByKind("expense");
  const category = (name: string) => cats.find((c) => c.name === name)!.id;
  const make = async (name: string, members: string[]) =>
    w.repos.groups.getGroup((await w.repos.groups.createGroup({ name, members })).id);
  const daLat = await make("Đà Lạt 12/2026", ["An", "Bình", "Chi"]);
  const longAn = await make("Long An 01/2027", ["Dũng"]);
  const add = (g: typeof daLat, payer: string, note: string, amount: number, cat: string, day: number) =>
    w.repos.groupExpenses.createGroupExpense({
      groupId: g.id,
      amount,
      payerMemberId: g.members.find((m) => (payer === "Tôi" ? m.isMe : m.displayName === payer))!.id,
      splitMode: "equal",
      shares: g.members.map((m) => ({ memberId: m.id })),
      occurredAt: new Date(2026, 11, day, 12).toISOString(),
      categoryId: category(cat),
      note,
    });
  await add(daLat, "Tôi", "khách sạn", 3_400_000, "Lưu trú", 20);
  await add(daLat, "Tôi", "thuê xe", 600_000, "Di chuyển", 20);
  await add(daLat, "An", "Lẩu gà lá é", 550_000, "Ăn uống", 21);
  await add(daLat, "Bình", "Cà phê Tùng", 200_000, "Ăn uống", 22);
  await add(daLat, "Bình", "nướng", 750_000, "Ăn uống", 22);
  await add(daLat, "Chi", "vé tham quan", 500_000, "Giải trí", 23);
  await add(longAn, "Dũng", "xăng", 300_000, "Di chuyển", 22);
  const chi = daLat.members.find((m) => m.displayName === "Chi")!;
  await w.repos.settlements.markPaid(daLat.id, chi.id, 1_000_000);
  w.s.selected = daLat.id;
  const ask = async (text: string) => {
    const replies = await w.mate.submit(text);
    expect(replies).toHaveLength(1);
    return replies[0];
  };
  return { ...w, daLat, longAn, ask };
}

const row = (label: string, amount: number) => ({ label, amount });

describe("AC1: who owes me", () => {
  it("lists An and Bình with the way to Tổng kết of the group", async () => {
    const w = await trips();
    expect((await w.ask("Ai còn nợ mình?")).answer).toEqual({
      title: "Còn thiếu bạn · 2 người",
      total: 1_500_000,
      rows: [row("An", 950_000), row("Bình", 550_000)],
      summary: { groupId: w.daLat.id, label: "Mở Tổng kết để đòi tiền" },
    });
    expect(post).not.toHaveBeenCalled();
  });

  it("answers for one person, and says when nothing is left", async () => {
    const w = await trips();
    expect((await w.ask("Bình còn nợ mình bao nhiêu?")).answer).toMatchObject({
      title: "Bình còn thiếu bạn",
      total: 550_000,
      rows: [],
    });
    expect(await w.ask("Chi nợ mình bao nhiêu?")).toEqual({ text: "Bạn và Chi không còn thiếu nhau." });
    expect(await w.ask("Mình nợ ai?")).toEqual({ text: "Bạn không cần trả ai trong Đà Lạt 12/2026." });
  });

  it("whom I owe, in the group named in the question, which stays unselected", async () => {
    const w = await trips();
    expect((await w.ask("Nhóm Long An mình cần trả ai?")).answer).toEqual({
      title: "Long An 01/2027 · Bạn cần trả · 1 người",
      total: 150_000,
      rows: [row("Dũng", 150_000)],
      summary: { groupId: w.longAn.id, label: "Mở Tổng kết" },
    });
    expect(w.s.selected).toBe(w.daLat.id);
    expect(await w.ask("Nhóm Long An ai còn nợ mình?")).toEqual({
      text: "Không còn ai thiếu tiền bạn trong Long An 01/2027.",
    });
  });
});

describe("AC2: totals", () => {
  it("the group", async () => {
    const w = await trips();
    expect((await w.ask("Nhóm Đà Lạt chi bao nhiêu?")).answer).toEqual({
      title: "Cả nhóm đã chi · 6 khoản",
      total: 6_000_000,
      rows: [],
      summary: { groupId: w.daLat.id, label: "Mở Tổng kết" },
    });
  });

  it("by category", async () => {
    const w = await trips();
    expect((await w.ask("Nhóm chi ăn uống hết bao nhiêu?")).answer).toEqual({
      title: "Ăn uống · 3 khoản",
      total: 1_500_000,
      rows: [row("Nướng", 750_000), row("Lẩu gà lá é", 550_000), row("Cà phê Tùng", 200_000)],
    });
    expect((await w.ask("Chi theo danh mục")).answer).toMatchObject({
      title: "Chi theo danh mục · 6 khoản",
      total: 6_000_000,
      rows: [row("Lưu trú", 3_400_000), row("Ăn uống", 1_500_000), row("Di chuyển", 600_000), row("Giải trí", 500_000)],
    });
  });

  it("by person: what they paid and their share, as in Tổng kết", async () => {
    const w = await trips();
    expect((await w.ask("Bình đã chi bao nhiêu?")).answer).toMatchObject({
      title: "Bình đã chi · 2 khoản",
      total: 950_000,
      rows: [row("Phải chịu", 1_500_000)],
    });
    expect((await w.ask("Mình chi bao nhiêu?")).answer).toMatchObject({ title: "Bạn đã chi · 2 khoản" });
    expect((await w.ask("Ai chi nhiều nhất?")).answer).toMatchObject({
      total: 6_000_000,
      rows: [row("Tôi", 4_000_000), row("Bình", 950_000), row("An", 550_000), row("Chi", 500_000)],
    });
  });

  it("by day, newest first", async () => {
    const w = await trips();
    expect((await w.ask("Hôm qua chi bao nhiêu?")).answer).toMatchObject({
      title: "Hôm qua · 2 khoản",
      total: 950_000,
    });
    expect((await w.ask("Chi theo ngày")).answer?.rows).toEqual([
      row("Hôm nay", 500_000),
      row("Hôm qua", 950_000),
      row("21/12", 550_000),
      row("20/12", 4_000_000),
    ]);
  });

  it("the day with the most spending comes first when that is the question", async () => {
    const w = await trips();
    expect((await w.ask("Ngày nào chi nhiều nhất?")).answer?.rows.slice(0, 2)).toEqual([
      row("20/12", 4_000_000),
      row("Hôm qua", 950_000),
    ]);
    expect((await w.ask("Chi nhiều nhất cho gì?")).answer?.rows[0]).toEqual(row("Lưu trú", 3_400_000));
  });

  it("several at once, and nothing found", async () => {
    const w = await trips();
    expect((await w.ask("Hôm qua Bình trả tiền ăn uống hết bao nhiêu?")).answer).toMatchObject({
      title: "Bình đã chi · Ăn uống · Hôm qua · 2 khoản",
      total: 950_000,
    });
    expect(await w.ask("Mua sắm hết bao nhiêu?")).toEqual({ text: "Chưa có khoản nào cho: Mua sắm." });
    const empty = await w.repos.groups.createGroup({ name: "Nhà trọ", members: ["Khoa"] });
    w.s.selected = empty.id;
    expect(await w.ask("Nhóm đã chi bao nhiêu?")).toEqual({ text: "Nhà trọ chưa có khoản chi nào." });
  });

  it("the five newest expenses, without a sum", async () => {
    const w = await trips();
    const { answer } = await w.ask("Các khoản gần đây");
    expect(answer).toMatchObject({ title: "Khoản gần đây", total: null });
    expect(answer?.rows).toHaveLength(5);
    expect(answer?.rows[0]).toEqual(row("Vé tham quan · Hôm nay", 500_000));
    expect(answer?.rows[4]).toEqual(row("Thuê xe · 20/12", 600_000));
  });

  it("the rows of a long list still add up to the total, and deleted expenses are left out", async () => {
    const w = await trips();
    const me = w.daLat.members[0].id;
    const ids: string[] = [];
    for (let i = 1; i <= 9; i++) {
      const e = await w.repos.groupExpenses.createGroupExpense({
        groupId: w.daLat.id,
        amount: i * 1_001,
        payerMemberId: me,
        splitMode: "equal",
        shares: [{ memberId: me }],
        occurredAt: NOW.toISOString(),
        categoryId: (await w.repos.categories.listByKind("expense")).find((c) => c.name === "Mua sắm")!.id,
        note: `quà ${i}`,
      });
      ids.push(e.id);
    }
    await w.repos.groupExpenses.softDeleteExpense(ids[8]);
    const { answer } = await w.ask("Mua sắm hết bao nhiêu?");
    expect(answer).toMatchObject({ title: "Mua sắm · 8 khoản", total: 36 * 1_001 });
    expect(answer?.rows).toHaveLength(6);
    expect(answer?.rows[5]).toEqual(row("3 khoản khác", 6 * 1_001));
    expect(answer?.rows.reduce((s, r) => s + r.amount, 0)).toBe(answer?.total);
  });
});

it("AC3: the numbers equal Tổng kết for the same data, also after a partial payment", async () => {
  const w = await trips();
  const an = w.daLat.members.find((m) => m.displayName === "An")!;
  await w.repos.settlements.markPaid(w.daLat.id, an.id, 123_456);
  const summary = await w.repos.settlements.getGroupSummary(w.daLat.id);
  const view = toSummaryView(w.daLat.members, summary, "Tôi");
  const owed = (await w.ask("Ai còn nợ mình?")).answer!;
  expect(owed.total).toBe(view.toCollect);
  expect(owed.rows).toEqual(
    view.items.filter((i) => i.amount > 0 && !i.iPay).map((i) => ({ label: i.name, amount: i.amount })),
  );
  const people = (await w.ask("Chi theo người")).answer!;
  for (const r of summary.rows) {
    const name = view.rows.find((v) => v.memberId === r.memberId)!.name;
    expect(people.rows.find((p) => p.label === name)?.amount).toBe(r.paid);
  }
  expect((await w.ask("Nhóm chi bao nhiêu?")).answer?.total).toBe(await w.repos.groupExpenses.groupTotal(w.daLat.id));
});

describe("the AI only picks the type of the question", () => {
  const HARD = "Tụi nó đang giữ của mình bao nhiêu vậy?";

  it("maps owed_to_me to the on-device answer, and names the group", async () => {
    const w = await trips();
    post.mockResolvedValue(answers.query);
    const { answer } = await w.ask(HARD);
    expect(answer).toMatchObject({ title: "Đà Lạt 12/2026 · Còn thiếu bạn · 2 người", total: 1_500_000 });
    expect(post.mock.calls[0][1]).toMatchObject({ sentence: HARD });
  });

  it.each([
    ["owed_to_me", 1_500_000],
    ["i_owe", undefined],
    ["group_total", 6_000_000],
    ["by_category", 6_000_000],
    ["by_person", 6_000_000],
    ["by_day", 6_000_000],
    ["recent", null],
  ])("%s", async (type, total) => {
    const w = await trips();
    post.mockResolvedValue({ intent: "query", query: { type } });
    expect((await w.ask("Từ đầu tới giờ sao rồi, bao nhiêu nhỉ?")).answer?.total).toBe(total);
  });

  it("covers every type of the contract", () => expect(MATE_QUERY_TYPES).toHaveLength(7));

  it("reads the category from the sentence, and never sends the group name", async () => {
    const w = await trips();
    post.mockResolvedValue({ intent: "query", query: { type: "by_category" } });
    const { answer } = await w.ask("Đi Đà Lạt lần này ăn uống tổng thiệt hại bao nhiêu?");
    expect(answer).toMatchObject({ title: "Đà Lạt 12/2026 · Ăn uống · 3 khoản", total: 1_500_000 });
    expect(JSON.stringify(post.mock.calls)).not.toContain("Đà Lạt");
  });

  it("a question never saves an expense, whatever the AI says", async () => {
    const w = await trips();
    const before = (await w.db.select().from(transactions)).length;
    post.mockResolvedValue(answers.addExpense);
    expect(await w.ask("Mình đưa An 500k rồi, vậy còn bao nhiêu?")).toEqual({
      text: "Mình chưa xử lý được câu này. Bạn thử lại nhé.",
    });
    expect(await w.db.select().from(transactions)).toHaveLength(before);
    expect(w.calls.onSaved).not.toHaveBeenCalled();
  });

  it("a refusal by the AI keeps its text and buttons on the question path too", async () => {
    const w = await trips();
    const text = "Mình chỉ giúp về chi tiêu nhóm, nên không trả lời câu này được.";
    for (const answer of [answers.refuse, answers.addExpense]) {
      post.mockResolvedValue(answer);
      const reply = await w.ask(HARD); // no amount in it, so an expense is a refusal as well
      expect(reply).toMatchObject({ text, suggests: true });
      expect(reply.actions).toHaveLength(3);
    }
  });

  it("without the AI the rules still answer, and other questions offer Thử lại", async () => {
    const w = await trips();
    w.s.online = false;
    expect((await w.ask("Ai còn nợ mình?")).answer?.total).toBe(1_500_000);
    const reply = await w.ask(HARD);
    expect(reply.actions?.map((a) => a.label)).toEqual(["Thử lại", "Nhập tay"]);
    w.s.online = true;
    post.mockRejectedValueOnce(new ApiError("timeout"));
    expect((await w.ask(HARD)).actions?.[0].label).toBe("Thử lại");
    post.mockResolvedValue(answers.query);
    expect((await reply.actions![0].run())![0].answer?.total).toBe(1_500_000);
  });
});

describe("the group of a question", () => {
  const press = (r: MateReply, label: string) => r.actions!.find((a) => a.label === label)!.run();

  it("asks which group when none is selected", async () => {
    const w = await trips();
    w.s.selected = null;
    const reply = await w.ask("Mình nợ Dũng bao nhiêu?");
    expect(reply.text).toBe("Bạn muốn xem nhóm nào?");
    expect((await press(reply, "Long An 01/2027"))![0].answer).toMatchObject({
      title: "Long An 01/2027 · Bạn cần trả Dũng",
      total: 150_000,
    });
  });

  it("offers another group for a name it does not know", async () => {
    const w = await trips();
    const reply = await w.ask("Nhóm Vũng Tàu chi bao nhiêu?");
    expect(reply.text).toBe("Bạn chưa có nhóm Vũng Tàu. Bạn muốn xem nhóm nào?");
    expect(await press(reply, "Chọn nhóm khác")).toBeNull();
    w.s.picked = w.longAn.id;
    expect((await press(reply, "Chọn nhóm khác"))![0].answer?.total).toBe(300_000);
  });

  it("without a group it offers Tạo nhóm and keeps no sentence to record", async () => {
    const w = world();
    const [reply] = await w.mate.submit("Ai còn nợ mình?");
    expect(reply.text).toBe("Bạn chưa có nhóm nào, nên chưa có khoản chi để xem.");
    expect(await press(reply, "Tạo nhóm")).toBeNull();
    expect(w.calls.createGroup).toHaveBeenCalledWith("", "");
  });

  it("a question after 'hết bao nhiêu vậy bạn?' is answered, not taken as the amount", async () => {
    const w = await trips();
    await w.ask("Cà phê Tùng");
    expect((await w.ask("Nhóm chi bao nhiêu?")).answer?.total).toBe(6_000_000);
  });
});

it("AC4: answers within the target on 5.000 expenses, using the group index", async () => {
  const w = world();
  await seedPerfData(w.db, buildPerfDataset({ endMonth: "2026-12" }));
  const [group] = await w.repos.groups.listGroups();
  w.s.selected = group.id;
  for (const text of [
    "Ai còn nợ mình?",
    "Nhóm chi bao nhiêu?",
    "Chi theo danh mục",
    "Chi theo người",
    "Chi theo ngày",
  ]) {
    const times: number[] = [];
    for (let i = 0; i < 5; i++) {
      const t0 = performance.now();
      const [reply] = await w.mate.submit(text);
      times.push(performance.now() - t0);
      expect(reply.answer ?? reply.text).toBeTruthy();
    }
    expect(times.sort((a, b) => a - b)[2]).toBeLessThanOrEqual(PERF_TARGET_MS.mateRules);
  }
}, 60_000);
