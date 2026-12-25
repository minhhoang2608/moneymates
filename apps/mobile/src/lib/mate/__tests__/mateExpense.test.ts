import { ApiError } from "@/api/errors";
import { askMate, type MateAiRequest } from "@/api/mate";
import { setApiAdapter } from "@/api/adapter";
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
import { catId } from "@/testing/repoTestUtils";
import { PERF_TARGET_MS } from "@/lib/perf/targets";

import answers from "../__fixtures__/answers.json";
import { createMateExpense, toLocalDate, type MateReply } from "..";

const NOW = new Date(2026, 11, 23, 19, 30);
const OFFLINE = "Câu này mình cần mạng mới hiểu được. Bạn thử lại khi có mạng, hoặc nhập tay nhé.";
const REFUSE = "Mình chỉ giúp về chi tiêu nhóm, nên không trả lời câu này được.";

const post = jest.fn<Promise<unknown>, [string, unknown]>();
afterAll(() => setApiAdapter(null));

function world() {
  const db = openTestDb().db as unknown as AnyDb;
  const repos = {
    transactions: createTransactionRepository(db),
    groups: createGroupRepository(db),
    groupExpenses: createGroupExpenseRepository(db),
    categories: createCategoryRepository(db),
    settlements: createSettlementRepository(db),
  };
  const s = { online: true, selected: null as string | null, picked: null as string | null };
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
  const rows = async () => (await db.select().from(transactions)).filter((r) => !r.deleted_at);
  const addGroup = async (name: string, members = ["An", "Bình", "Chi"]) =>
    repos.groups.getGroup((await repos.groups.createGroup({ name, members })).id);
  return { db, repos, s, calls, mate, rows, addGroup };
}

/** Đà Lạt (selected) and Long An, each with Tôi, An, Bình and Chi. */
async function trips() {
  const w = world();
  const daLat = await w.addGroup("Đà Lạt 12/2026");
  const longAn = await w.addGroup("Long An 01/2027");
  w.s.selected = daLat.id;
  return { ...w, daLat, longAn };
}

const press = async (r: MateReply | undefined, label: string) => {
  const action = r?.actions?.find((a) => a.label === label);
  if (!action) throw new Error(`no "${label}" in ${r?.actions?.map((a) => a.label).join(", ")}`);
  return action.run();
};
const labels = (r: MateReply) => r.actions?.map((a) => a.label);

beforeEach(() => {
  post.mockReset().mockRejectedValue(new Error("the AI must not be called"));
  setApiAdapter({ post, get: jest.fn(), postMultipart: jest.fn() } as never);
});

describe("AC1: a simple sentence is saved at once", () => {
  it("An trả lẩu 800k → lẩu, 800.000đ, An, equal among 4", async () => {
    const w = await trips();
    const [reply, ...more] = await w.mate.submit("An trả lẩu 800k");
    expect(more).toEqual([]);
    const [row] = await w.rows();
    const an = w.daLat.members.find((m) => m.displayName === "An")!;
    expect(row).toMatchObject({
      note: "Lẩu",
      amount: 800_000,
      paid_by_member_id: an.id,
      group_id: w.daLat.id,
      split_mode: "equal",
      occurred_at: NOW.toISOString(),
    });
    expect((await w.repos.groupExpenses.getShares(row.id)).map((x) => x.amount)).toEqual(Array(4).fill(200_000));
    expect(reply.card).toEqual({
      txnId: row.id,
      name: "Lẩu",
      amount: 800_000,
      payerName: "An",
      splitMode: "equal",
      shareCount: 4,
      categoryName: "Ăn uống",
      groupName: "Đà Lạt 12/2026",
      date: "2026-12-23",
    });
    expect(w.calls.onSaved).toHaveBeenCalledTimes(1);
    expect(post).not.toHaveBeenCalled();
  });
});

describe("AC2: the group named in the sentence is kept", () => {
  it("switches to Long An and the next sentence goes there too", async () => {
    const w = await trips();
    const replies = await w.mate.submit("Trip Long An, An trả lẩu 800k");
    expect(replies[0]).toEqual({ text: "Đã chuyển sang Long An 01/2027", notice: true });
    expect(replies[1].card?.groupName).toBe("Long An 01/2027");
    const next = await w.mate.submit("cà phê 60k");
    expect(next).toHaveLength(1);
    expect(next[0].card).toMatchObject({ groupName: "Long An 01/2027", payerName: "Tôi", amount: 60_000 });
    expect((await w.rows()).every((r) => r.group_id === w.longAn.id)).toBe(true);
  });

  it("switches on a group phrase without a comma and keeps it (#804)", async () => {
    const w = await trips();
    const replies = await w.mate.submit("An trả lẩu 800k vào nhóm Long An");
    expect(replies[0]).toEqual({ text: "Đã chuyển sang Long An 01/2027", notice: true });
    expect(replies[1].card?.groupName).toBe("Long An 01/2027");
    const next = await w.mate.submit("cà phê 60k");
    expect(next[0].card).toMatchObject({ groupName: "Long An 01/2027" });
  });

  it("sends the AI a sentence without the group phrase (#804)", async () => {
    const w = await trips();
    post.mockResolvedValue(answers.refuse);
    await w.mate.submit("ăn tối 200k 300k vào nhóm Long An");
    const body = post.mock.calls[0][1] as MateAiRequest;
    expect(body.sentence).toBe("ăn tối 200k 300k");
    expect(body.sentence).not.toMatch(/nhóm/i);
    expect(body.members).toEqual(["Tôi", "An", "Bình", "Chi"]);
  });

  it("keeps the phrase out of the name after Tạo nhóm and Chọn nhóm khác (#804)", async () => {
    const w = await trips();
    const [ask] = await w.mate.submit("mình trả khách sạn 1tr2 vào nhóm Vung Tau");
    expect(await press(ask, "Tạo nhóm Vung Tau")).toBeNull();
    const [, rest] = w.calls.createGroup.mock.calls[0];
    expect(rest).not.toMatch(/nhóm|Vung Tau/i);
    w.s.picked = w.longAn.id;
    const done = await press(ask, "Chọn nhóm khác");
    expect(done!.at(-1)!.card!.name).not.toMatch(/nhóm|Vung Tau/i);
  });

  it("keeps the phrase out of the name after picking among several groups (#804)", async () => {
    const w = await trips();
    await w.addGroup("Hà Nội Xuân");
    await w.addGroup("Hà Nội Thu");
    const [ask] = await w.mate.submit("mình trả vé xe 60k vào nhóm Hà Nội");
    expect(ask.actions!.length).toBeGreaterThan(1);
    const done = await ask.actions![0].run();
    expect(done!.at(-1)!.card!.name).not.toMatch(/nhóm|Hà Nội/i);
  });

  it("asks when two groups fit, then saves in the picked one with the whole name", async () => {
    const w = await trips();
    const [ask] = await w.mate.submit("Mình đổ xăng đi Long An 200k");
    expect(ask.text).toBe("Bạn muốn ghi vào nhóm Đà Lạt hay Long An?");
    expect(labels(ask)).toEqual(["Đà Lạt 12/2026", "Long An 01/2027"]);
    expect(await w.rows()).toHaveLength(0);
    const done = await press(ask, "Đà Lạt 12/2026");
    expect(done![0].card).toMatchObject({ name: "Mình đổ xăng đi Long An", groupName: "Đà Lạt 12/2026" });
  });

  it("an unknown group can be created or replaced by another one", async () => {
    const w = await trips();
    const [ask] = await w.mate.submit("Trip Vũng Tàu, mình trả khách sạn 1tr2");
    expect(labels(ask)).toEqual(["Tạo nhóm Vũng Tàu", "Chọn nhóm khác"]);
    expect(await press(ask, "Tạo nhóm Vũng Tàu")).toBeNull();
    expect(w.calls.createGroup).toHaveBeenCalledWith("Vũng Tàu", "mình trả khách sạn 1tr2");
    expect(await press(ask, "Chọn nhóm khác")).toBeNull(); // closed without a choice
    expect(await w.rows()).toHaveLength(0);
    w.s.picked = w.longAn.id;
    const done = await press(ask, "Chọn nhóm khác");
    expect(done!.at(-1)!.card).toMatchObject({ amount: 1_200_000, groupName: "Long An 01/2027", name: "Khách sạn" });
  });
});

describe("AC3: missing information is asked for, never guessed", () => {
  it("asks for the amount, then saves with the answer", async () => {
    const w = await trips();
    const [ask] = await w.mate.submit("Cà phê Tùng");
    expect(ask).toEqual({ text: "Cà phê Tùng hết bao nhiêu vậy bạn?" });
    expect(await w.rows()).toHaveLength(0);
    const [done] = await w.mate.submit("hết 200k");
    expect(done.card).toMatchObject({ name: "Cà phê Tùng", amount: 200_000, payerName: "Tôi" });
  });

  it("a new sentence instead of an amount drops the question", async () => {
    const w = await trips();
    await w.mate.submit("Cà phê Tùng");
    const [done] = await w.mate.submit("phở 50k");
    expect(done.card).toMatchObject({ name: "Phở", amount: 50_000 });
    expect(await w.rows()).toHaveLength(1);
  });

  it("offers the members and Thêm Dũng for a payer who is not in the group", async () => {
    const w = await trips();
    const [ask] = await w.mate.submit("Dũng trả lẩu 800k");
    expect(labels(ask)).toEqual(["Tôi", "An", "Bình", "Chi", "Thêm Dũng"]);
    expect(await w.rows()).toHaveLength(0);
    const picked = await press(ask, "Bình");
    expect(picked![0].card).toMatchObject({ payerName: "Bình", shareCount: 4 });
  });

  it("Thêm Dũng adds the member and splits among everybody", async () => {
    const w = await trips();
    const [ask] = await w.mate.submit("Dũng trả lẩu 800k");
    const done = await press(ask, "Thêm Dũng");
    expect(done![0].card).toMatchObject({ payerName: "Dũng", shareCount: 5, amount: 800_000 });
    const shares = await w.repos.groupExpenses.getShares(done![0].card!.txnId);
    expect(shares.reduce((t, x) => t + x.amount, 0)).toBe(800_000);
  });

  it("saves only the named sharers (#712)", async () => {
    const w = await trips();
    const [reply] = await w.mate.submit("hom qua Binh tra tien taxi het 240 nghin chia cho Binh va Chi thoi");
    expect(reply.card).toMatchObject({ name: "Tien taxi", amount: 240_000, shareCount: 2 });
    expect(await w.repos.groupExpenses.getShares(reply.card!.txnId)).toHaveLength(2);
  });

  it("opens the form when a named sharer is unknown, saving nothing (#712)", async () => {
    const w = await trips();
    const sentence = "taxi 100k chia cho Bình và Dũng";
    const [reply] = await w.mate.submit(sentence);
    expect(reply.text).toBe("Mình chưa rõ chia cho những ai. Bạn nhập tay giúp mình nhé.");
    expect(await w.rows()).toHaveLength(0);
    await press(reply, "Nhập tay");
    expect(w.calls.openManual).toHaveBeenCalledWith(sentence, w.daLat.id);
  });

  it("keeps the named sharers when the payer is chosen afterwards (#712)", async () => {
    const w = await trips();
    const [ask] = await w.mate.submit("Dũng trả taxi 90k chia cho Bình và Chi");
    const done = await press(ask, "Thêm Dũng");
    expect(done![0].card).toMatchObject({ payerName: "Dũng", shareCount: 2 });
  });

  it("still asks who paid after the amount was missing too", async () => {
    const w = await trips();
    await w.mate.submit("Dũng trả cà phê");
    const [ask] = await w.mate.submit("200");
    expect(labels(ask)).toContain("Thêm Dũng");
    expect((await press(ask, "An"))![0].card).toMatchObject({ amount: 200_000, payerName: "An" });
  });
});

it("AC4: without a group nothing is saved and Tạo nhóm keeps the sentence", async () => {
  const w = world();
  const [ask] = await w.mate.submit("An trả lẩu 800k");
  expect(ask.text).toBe("Bạn chưa có nhóm nào. Tạo nhóm trước, rồi mình ghi khoản này vào đó.");
  expect(labels(ask)).toEqual(["Tạo nhóm"]);
  expect(await press(ask, "Tạo nhóm")).toBeNull();
  expect(w.calls.createGroup).toHaveBeenCalledWith("", "An trả lẩu 800k");
  const group = await w.addGroup("Đà Lạt");
  const [done] = await w.mate.runIn("An trả lẩu 800k", group.id);
  expect(done.card).toMatchObject({ groupName: "Đà Lạt", payerName: "An" });
  expect(w.s.selected).toBe(group.id);
});

describe("AC5: offline", () => {
  const HARD = "ăn tối với cả nhóm 200k 300k";

  it("a simple sentence is saved by the rules", async () => {
    const w = await trips();
    w.s.online = false;
    expect((await w.mate.submit("phở 50k"))[0].card).toMatchObject({ name: "Phở", amount: 50_000 });
  });

  it("a sentence that needs the AI offers Thử lại and Nhập tay", async () => {
    const w = await trips();
    w.s.online = false;
    const [ask] = await w.mate.submit(HARD);
    expect(ask.text).toBe(OFFLINE);
    expect(labels(ask)).toEqual(["Thử lại", "Nhập tay"]);
    expect(post).not.toHaveBeenCalled();
    expect(await press(ask, "Nhập tay")).toBeNull();
    expect(w.calls.openManual).toHaveBeenCalledWith(HARD, w.daLat.id);
    w.s.online = true;
    post.mockResolvedValue(answers.addExpenseNulls);
    expect((await press(ask, "Thử lại"))![0].card).toMatchObject({ amount: 300_000 });
  });

  it.each([
    ["timeout", "Mình nghĩ lâu quá mà chưa ra. Bạn thử lại, hoặc nhập tay nhé.", ["Thử lại", "Nhập tay"]],
    ["quota_exceeded", "Bạn đã dùng hết lượt hỏi AI hôm nay. Bạn nhập tay giúp mình nhé.", ["Nhập tay"]],
    [
      "ai_unavailable",
      "AI đang tạm thời không trả lời được. Bạn thử lại sau ít phút, hoặc nhập tay nhé.",
      ["Thử lại", "Nhập tay"],
    ],
    [
      "invalid_input",
      "AI đang tạm thời không trả lời được. Bạn thử lại sau ít phút, hoặc nhập tay nhé.",
      ["Thử lại", "Nhập tay"],
    ],
  ] as const)("a %s error while online has its own text and is never the offline text", async (code, text, buttons) => {
    const w = await trips();
    post.mockRejectedValue(new ApiError(code));
    const [ask] = await w.mate.submit(HARD);
    expect(ask.text).toBe(text);
    expect(ask.text).not.toBe(OFFLINE);
    expect(labels(ask)).toEqual(buttons);
    expect(await w.rows()).toHaveLength(0);
  });
});

describe("AC6, AC8, AC9: the AI answer", () => {
  it("sends only the sentence, the categories and the members of the group", async () => {
    const w = await trips();
    await w.addGroup("Nhà trọ", ["Khoa"]);
    post.mockResolvedValue(answers.refuse);
    await w.mate.submit("Trip Long An, ăn tối 200k 300k");
    expect(post).toHaveBeenCalledTimes(1);
    const [path, body] = post.mock.calls[0];
    expect(path).toBe("/ai/mate");
    expect(Object.keys(body as object).sort()).toEqual(["categories", "members", "sentence"]);
    expect((body as MateAiRequest).sentence).toBe("ăn tối 200k 300k");
    expect((body as MateAiRequest).members).toEqual(["Tôi", "An", "Bình", "Chi"]);
    expect(JSON.stringify(body)).not.toMatch(/Long An|Đà Lạt|Nhà trọ|Khoa/);
  });

  it("saves the fields it returned, on its date", async () => {
    const w = await trips();
    post.mockResolvedValue(answers.addExpense);
    const [done] = await w.mate.submit("Ăn tối cả nhóm, Bình ứng 200k rồi 300k");
    expect(done.card).toMatchObject({
      name: "Ăn tối",
      amount: 500_000,
      payerName: "Bình",
      categoryName: "Ăn uống",
      date: "2026-12-22",
    });
  });

  it("never shows or stores a name that is not in the sentence", async () => {
    const w = await trips();
    post.mockResolvedValue(answers.foreignName);
    const replies = await w.mate.submit("lẩu 200k 300k");
    expect(replies[0].card).toMatchObject({ name: "Lẩu", amount: 300_000 });
    expect(JSON.stringify([replies, await w.rows()])).not.toContain("Khuyến mãi");
  });

  it.each([
    ["Dũng trả lẩu 200k 300k", ["Tôi", "An", "Bình", "Chi", "Thêm Dũng"], "Bình", "Lẩu"],
    ["Dũng trả 500k", ["Tôi", "An", "Bình", "Chi", "Thêm Dũng"], "Bình", null],
    ["Dũng trả lẩu 200k 300k", ["Tôi", "An", "Bình", "Chi", "Thêm Dũng"], "Thêm Dũng", "Lẩu"],
  ])("asks who paid when %s names somebody who is not in the group", async (text, options, pick, name) => {
    const w = await trips();
    post.mockResolvedValue(answers.addExpenseNulls);
    const [ask] = await w.mate.submit(text);
    expect(ask.text).toBe("Nhóm này chưa có Dũng. Ai là người trả?");
    expect(labels(ask)).toEqual(options);
    expect(await w.rows()).toHaveLength(0);
    const done = await press(ask, pick);
    expect(done![0].card).toMatchObject({ amount: 300_000, payerName: pick.replace("Thêm ", "") });
    if (name) expect(done![0].card?.name).toBe(name);
    expect(await w.rows()).toHaveLength(1);
  });

  it("asks which one when the payer fits two members, and keeps the AI's other fields", async () => {
    const w = await trips();
    const group = await w.addGroup("Nhà trọ", ["Nguyễn An", "Trần An"]);
    w.s.selected = group.id;
    post.mockResolvedValue({
      ...answers.addExpense,
      expense: { ...answers.addExpense.expense, payer: null, category: "Giải trí" },
    });
    const [ask] = await w.mate.submit("An trả ăn tối 200k 300k");
    expect(labels(ask)).toEqual(["Nguyễn An", "Trần An", "Thêm An"]);
    expect(await w.rows()).toHaveLength(0);
    const done = await press(ask, "Trần An");
    expect(done![0].card).toMatchObject({
      payerName: "Trần An",
      amount: 500_000,
      name: "Ăn tối",
      categoryName: "Giải trí",
      date: "2026-12-22",
    });
  });

  it("#1020: an unsure payer with no payer from the AI saves nothing and asks Ai là người trả?", async () => {
    const w = await trips();
    post.mockResolvedValue({
      ...answers.addExpense,
      expense: { ...answers.addExpense.expense, payer: null },
    });
    const replies = await w.mate.submit("An đã kịp trả 800k taxi");
    expect(await w.rows()).toHaveLength(0);
    const ask = replies[replies.length - 1];
    expect(ask.text).toBe("Ai là người trả?");
    // No name to add, so there is no "Thêm …" button; only the members.
    expect(labels(ask)?.some((l) => l.startsWith("Thêm"))).toBe(false);
    expect(labels(ask)).toEqual(expect.arrayContaining(["An", "Bình", "Chi"]));
  });

  it("Tôi stays the payer when the sentence names nobody, and the AI's member wins over the question", async () => {
    const w = await trips();
    post.mockResolvedValue(answers.addExpenseNulls);
    expect((await w.mate.submit("lẩu 200k 300k"))[0].card?.payerName).toBe("Tôi");
    post.mockResolvedValue(answers.addExpense);
    expect((await w.mate.submit("Dũng trả ăn tối 200k 300k"))[0].card?.payerName).toBe("Bình");
  });

  it("a null date means now, and a day word in the sentence wins", async () => {
    const w = await trips();
    post.mockResolvedValue(answers.addExpenseNulls);
    expect((await w.mate.submit("lẩu 200k 300k"))[0].card?.date).toBe("2026-12-23");
    expect((await w.mate.submit("hôm kia lẩu 200k 300k"))[0].card?.date).toBe("2026-12-21");
  });

  it("the rules also save on the day in the sentence", async () => {
    const w = await trips();
    const [done] = await w.mate.submit("hôm qua An trả lẩu 800k");
    expect(done.card).toMatchObject({ name: "Lẩu", date: "2026-12-22" });
    expect(toLocalDate(new Date((await w.rows())[0].occurred_at))).toBe("2026-12-22");
  });

  it.each([
    ["free text", "Chào bạn, đây là số tài khoản"],
    ["an unknown intent", { intent: "delete_all" }],
    ["a fractional amount", { intent: "add_expense", expense: { ...answers.addExpense.expense, amount: 1.5 } }],
    ["a missing field", { intent: "add_expense", expense: { amount: 5000, split: "equal" } }],
    ["an unknown question", { intent: "query", query: { type: "password" } }],
  ])("refuses %s", async (_name, raw) => {
    const w = await trips();
    post.mockResolvedValue(raw);
    expect((await w.mate.submit("lẩu 200k 300k")).map((r) => r.text)).toEqual([REFUSE]);
    expect(await w.rows()).toHaveLength(0);
  });
});

it("AC7: answers a simple sentence within the target on 5.000 expenses", async () => {
  const w = world();
  await seedPerfData(w.db, buildPerfDataset({ endMonth: "2026-12" }));
  const [group] = await w.repos.groups.listGroups();
  w.s.selected = group.id;
  const times: number[] = [];
  for (let i = 0; i < 5; i++) {
    const t0 = performance.now();
    const [done] = await w.mate.submit("phở 50k");
    times.push(performance.now() - t0);
    expect(done.card?.amount).toBe(50_000);
  }
  expect(times.sort((a, b) => a - b)[2]).toBeLessThanOrEqual(PERF_TARGET_MS.mateRules);
}, 60_000);

describe("#731: amounts in words are an expense, never a summary", () => {
  it.each([
    "hôm bữa ăn sáng ở quán góc đường tốn hai trăm ba chục ngàn mình ứng trước",
    "hom bua an sang o quan goc duong ton hai tram ba chuc ngan minh ung truoc",
  ])("%s saves 230.000đ paid by Tôi without the AI", async (text) => {
    const w = await trips();
    const replies = await w.mate.submit(text);
    const [row] = await w.rows();
    expect(row).toMatchObject({ amount: 230_000, group_id: w.daLat.id });
    expect(replies[0].card).toMatchObject({ amount: 230_000, payerName: "Tôi" });
    expect(post).not.toHaveBeenCalled();
  });
});

describe("#786: the saved name starts with a capital and matches the card", () => {
  const HOM = "hôm bữa ăn sáng ở quán góc đường tốn hai trăm ba chục ngàn mình ứng trước";
  const HOM_ASCII = "hom bua an sang o quan goc duong ton hai tram ba chuc ngan minh ung truoc";

  it.each([
    [HOM, "Hôm"],
    [HOM_ASCII, "Hom"],
  ])("%s → note %s…, category Ăn uống, card.name = note", async (text, start) => {
    const w = await trips();
    const [reply] = await w.mate.submit(text);
    const [row] = await w.rows();
    expect(row.note!.startsWith(start)).toBe(true);
    expect(row.category_id).toBe(catId("Ăn uống"));
    expect(reply.card?.name).toBe(row.note);
    expect(reply.card?.categoryName).toBe("Ăn uống");
  });

  it("Tien nuoc… saves as Tien nuoc… in Hoá đơn", async () => {
    const w = await trips();
    const [reply] = await w.mate.submit("tien nuoc 90k");
    const [row] = await w.rows();
    expect(row.note).toBe("Tien nuoc");
    expect(row.category_id).toBe(catId("Hoá đơn"));
    expect(reply.card?.name).toBe(row.note);
  });

  it("the AI path capitalises a lower-case expense.name", async () => {
    const w = await trips();
    post.mockResolvedValue({
      ...answers.addExpense,
      expense: { ...answers.addExpense.expense, name: "ăn tối" },
    });
    const [done] = await w.mate.submit("ăn tối cả nhóm, Bình ứng 200k rồi 300k");
    const [row] = await w.rows();
    expect(row.note).toBe("Ăn tối");
    expect(done.card?.name).toBe(row.note);
  });

  it("the ask-payer path saves a lower-case name capitalised", async () => {
    const w = await trips();
    const [ask] = await w.mate.submit("Dũng trả đổ xăng 300k");
    const done = await press(ask, "Bình");
    const [row] = await w.rows();
    expect(row.note!.charAt(0)).toBe(row.note!.charAt(0).toLocaleUpperCase("vi"));
    expect(done![0].card?.name).toBe(row.note);
  });
});
