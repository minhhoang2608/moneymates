import { setApiAdapter } from "@/api/adapter";
import { askMate } from "@/api/mate";
import {
  createCategoryRepository,
  createCustomCurrencyRepository,
  createGroupExpenseRepository,
  createGroupRepository,
  createSettlementRepository,
  createTransactionRepository,
} from "@/db/repositories";
import { transactions } from "@/db/schema";
import type { AnyDb } from "@/db/seed";
import { openTestDb } from "@/db/testing/testDb";
import { formatMoney } from "@/lib/money";

import answers from "../__fixtures__/answersCurrency.json";
import { createMateExpense } from "..";

const NOW = new Date(2026, 11, 23, 19, 30);
const QUESTION = "Nhóm Bangkok dùng USD. Khoản này hết bao nhiêu USD?";
const post = jest.fn<Promise<unknown>, [string, unknown]>();
afterAll(() => setApiAdapter(null));

async function world(groupName: string, currency: string, online = true) {
  const db = openTestDb().db as unknown as AnyDb;
  const repos = {
    transactions: createTransactionRepository(db),
    groups: createGroupRepository(db),
    groupExpenses: createGroupExpenseRepository(db),
    categories: createCategoryRepository(db),
    settlements: createSettlementRepository(db),
    customCurrencies: createCustomCurrencyRepository(db),
  };
  const g = await repos.groups.createGroup({ name: groupName, currency, members: ["An", "Bình"] });
  let selected: string | null = g.id;
  const mate = createMateExpense({
    repos,
    now: () => NOW,
    isOnline: () => online,
    askAi: askMate,
    currentGroupId: async () => selected,
    selectGroup: async (id) => {
      selected = id;
    },
    pickGroup: async () => null,
    createGroup: jest.fn(),
    openManual: jest.fn(),
    onSaved: jest.fn(),
  });
  const rows = async () => (await db.select().from(transactions)).filter((r) => !r.deleted_at);
  return { mate, rows, groupId: g.id };
}

beforeEach(() => {
  post.mockReset().mockRejectedValue(new Error("the AI must not be called"));
  setApiAdapter({ post, get: jest.fn(), postMultipart: jest.fn() } as never);
});

describe("AC2: Mate records in the group currency", () => {
  it("JPY 'Tokyo': 'ramen 1500' saves 1500 JPY and the card says 1.500 JPY", async () => {
    const w = await world("Tokyo", "JPY");
    const replies = await w.mate.submit("ramen 1500");
    const card = replies.find((r) => r.card)?.card;
    expect(card?.currency).toMatchObject({ code: "JPY", minorDigits: 0 });
    expect(formatMoney(card?.amount as number, card?.currency as never)).toBe("1.500 JPY");
    const [row] = await w.rows();
    expect([row.amount, row.currency]).toEqual([1500, "JPY"]);
    expect(post).not.toHaveBeenCalled();
  });

  it("JPY: 'ramen 2k' is 2000", async () => {
    const w = await world("Tokyo", "JPY");
    await w.mate.submit("ramen 2k");
    expect((await w.rows())[0].amount).toBe(2000);
  });

  it("USD: 'taxi 12,5' saves 1250 cents", async () => {
    const w = await world("Bangkok", "USD");
    const replies = await w.mate.submit("taxi 12,5");
    expect(replies.some((r) => r.card)).toBe(true);
    expect((await w.rows())[0]).toMatchObject({ amount: 1250, currency: "USD" });
  });

  it("'nhóm đã chi bao nhiêu' answers in JPY", async () => {
    const w = await world("Tokyo", "JPY");
    await w.mate.submit("ramen 1500");
    const [a] = await w.mate.submit("nhóm đã chi bao nhiêu");
    expect(a.answer?.currency).toMatchObject({ code: "JPY" });
    expect(a.answer?.total).toBe(1500);
    expect(post).not.toHaveBeenCalled();
  });

  it("a VND group is unchanged: no currency on the card", async () => {
    const w = await world("Đà Lạt", "VND");
    const card = (await w.mate.submit("lẩu 800k")).find((r) => r.card)?.card;
    expect(card?.currency).toBeUndefined();
    expect(card?.amount).toBe(800_000);
  });
});

describe("AC3: another currency asks the question", () => {
  it.each(["lẩu 800k", "lẩu 20 euro"])("%s in USD asks, saves nothing, then 25 saves 2500 USD", async (text) => {
    const w = await world("Bangkok", "USD");
    const [ask] = await w.mate.submit(text);
    expect(ask.text).toBe(QUESTION);
    expect(await w.rows()).toHaveLength(0);
    const out = await w.mate.submit("25");
    expect(out.find((r) => r.card)?.card).toMatchObject({ amount: 2500, name: "Lẩu", categoryName: "Ăn uống" });
    expect((await w.rows())[0]).toMatchObject({ amount: 2500, currency: "USD" });
  });

  it("keeps the payer and asks again for a second foreign answer", async () => {
    const w = await world("Bangkok", "USD");
    await w.mate.submit("An trả lẩu 20 euro");
    const [again] = await w.mate.submit("30 euro");
    expect(again.text).toBe(QUESTION);
    expect(await w.rows()).toHaveLength(0);
    const out = await w.mate.submit("12,5");
    expect(out.find((r) => r.card)?.card).toMatchObject({ amount: 1250, payerName: "An" });
  });

  it("the AI's other_currency follows the same path", async () => {
    const w = await world("Bangkok", "USD");
    post.mockResolvedValueOnce(answers.otherCurrency);
    const [ask] = await w.mate.submit("lẩu hai mươi");
    expect(ask.text).toBe(QUESTION);
    expect(await w.rows()).toHaveLength(0);
    expect(post.mock.calls[0][1]).toMatchObject({ currency: "USD", decimals: 2 });
    post.mockRejectedValue(new Error("no AI"));
    const out = await w.mate.submit("25");
    expect(out.find((r) => r.card)?.card?.amount).toBe(2500);
  });

  it("the AI's USD amount saves in cents", async () => {
    const w = await world("Bangkok", "USD");
    post.mockResolvedValueOnce(answers.usdAmount);
    await w.mate.submit("lẩu hai mươi lăm");
    expect((await w.rows())[0]).toMatchObject({ amount: 2500, currency: "USD" });
  });
});

describe("AC4: offline and speed", () => {
  it("offline in a USD group: the rules path still saves; an unreadable sentence shows the offline reply", async () => {
    const w = await world("Bangkok", "USD", false);
    expect((await w.mate.submit("taxi 12,5")).some((r) => r.card)).toBe(true);
    const [r] = await w.mate.submit("hôm qua đi chơi với mấy đứa hết ba trăm");
    expect(r.text).toMatch(/cần mạng/);
  });

  it("the rules path answers in < 300 ms without the AI", async () => {
    const w = await world("Tokyo", "JPY");
    const t0 = performance.now();
    await w.mate.submit("ramen 1500");
    await w.mate.submit("nhóm đã chi bao nhiêu");
    expect(performance.now() - t0).toBeLessThan(300);
    expect(post).not.toHaveBeenCalled();
  });
});
