import { configureDeviceIdStore } from "@/api/deviceId";
import { askMate, MATE_TIMEOUT_MS } from "@/api/mate";
import {
  createCategoryRepository,
  createGroupExpenseRepository,
  createGroupRepository,
  createSettlementRepository,
  createTransactionRepository,
} from "@/db/repositories";
import { transactions } from "@/db/schema";
import type { AnyDb } from "@/db/seed";
import { openTestDb } from "@/db/testing/testDb";

import answers from "../__fixtures__/answers.json";
import { createMateExpense, toLocalDate } from "..";

/** Mate through the real client and live adapter; only `fetch` is faked. */
const NOW = new Date(2026, 11, 23, 19, 30);
const TIMEOUT = "Mình nghĩ lâu quá mà chưa ra. Bạn thử lại, hoặc nhập tay nhé.";
const UNAVAILABLE = "AI đang tạm thời không trả lời được. Bạn thử lại sau ít phút, hoặc nhập tay nhé.";
const RATE_LIMIT = "Bạn đã dùng hết lượt hỏi AI hôm nay. Bạn nhập tay giúp mình nhé.";
const fetchMock = jest.fn();

beforeEach(() => {
  configureDeviceIdStore({ get: async () => null, set: async () => {} });
  process.env.EXPO_PUBLIC_API_URL = "https://api.test";
  fetchMock.mockReset();
  global.fetch = fetchMock as unknown as typeof fetch;
});
afterEach(() => {
  jest.useRealTimers();
  delete process.env.EXPO_PUBLIC_API_URL;
  configureDeviceIdStore(null);
});

async function world() {
  const db = openTestDb().db as unknown as AnyDb;
  const groups = createGroupRepository(db);
  const group = await groups.createGroup({ name: "Đà Lạt", members: ["An", "Bình"] });
  const mate = createMateExpense({
    repos: {
      groups,
      transactions: createTransactionRepository(db),
      groupExpenses: createGroupExpenseRepository(db),
      categories: createCategoryRepository(db),
      settlements: createSettlementRepository(db),
    },
    now: () => NOW,
    isOnline: () => true,
    askAi: askMate,
    currentGroupId: async () => group.id,
    selectGroup: async () => {},
    pickGroup: async () => null,
    createGroup: jest.fn(),
    openManual: jest.fn(),
    onSaved: jest.fn(),
  });
  return { mate, rows: () => db.select().from(transactions) };
}

const respond = (status: number, body: unknown) => ({ ok: status < 400, status, json: async () => body });

describe("AC3: the server can't answer", () => {
  it.each([
    [503, { error: "ai_unavailable" }],
    [503, { error: "ai_disabled" }],
    [404, "<html>an older server</html>"],
  ])("%s %j → unavailable text with Thử lại / Nhập tay, nothing saved", async (status, body) => {
    const { mate, rows } = await world();
    fetchMock.mockResolvedValue(respond(status, body));
    const [reply] = await mate.submit("ăn tối 200k 300k");
    expect(reply.text).toBe(UNAVAILABLE);
    expect(reply.actions?.map((a) => a.label)).toEqual(["Thử lại", "Nhập tay"]);
    expect(await rows()).toHaveLength(0);
  });

  it("429 says the daily AI quota is used up, with no Thử lại", async () => {
    const { mate, rows } = await world();
    fetchMock.mockResolvedValue(respond(429, { error: "quota_exceeded" }));
    const [reply] = await mate.submit("ăn tối 200k 300k");
    expect(reply.text).toBe(RATE_LIMIT);
    expect(reply.actions?.map((a) => a.label)).toEqual(["Nhập tay"]);
    expect(await rows()).toHaveLength(0);
  });

  it("a request that fails while the phone is online is not the offline text", async () => {
    const { mate } = await world();
    fetchMock.mockRejectedValue(new Error("Network request failed"));
    const [reply] = await mate.submit("ăn tối 200k 300k");
    expect(reply.text).toBe(UNAVAILABLE);
  });

  it("a request that never answers ends with the timeout reply", async () => {
    const { mate, rows } = await world();
    let sent: () => void = () => {};
    const waiting = new Promise<void>((r) => (sent = r));
    fetchMock.mockImplementation(() => {
      sent();
      return new Promise(() => {});
    });
    jest.useFakeTimers({ doNotFake: ["setImmediate", "nextTick", "queueMicrotask", "Date", "performance"] });
    const answer = mate.submit("ăn tối 200k 300k");
    await waiting;
    jest.advanceTimersByTime(MATE_TIMEOUT_MS);
    const [reply] = await answer;
    expect(reply.text).toBe(TIMEOUT);
    expect(reply.actions?.map((a) => a.label)).toEqual(["Thử lại", "Nhập tay"]);
    expect(await rows()).toHaveLength(0);
  });
});

it("sends me as Tôi when the profile has no name, and reads that payer back as me", async () => {
  const { mate } = await world();
  const { addExpense } = answers;
  fetchMock.mockResolvedValue(respond(200, { ...addExpense, expense: { ...addExpense.expense, payer: "Tôi" } }));
  const [reply] = await mate.submit("Dũng trả ăn tối 200k 300k");
  expect(JSON.parse(fetchMock.mock.calls[0][1].body).members).toEqual(["Tôi", "An", "Bình"]);
  expect(reply.card?.payerName).toBe("Tôi");
});

describe("AC5: answers through the live adapter", () => {
  it("a name that is not in the sentence is never shown or stored", async () => {
    const { mate, rows } = await world();
    fetchMock.mockResolvedValue(respond(200, answers.foreignName));
    const replies = await mate.submit("lẩu 200k 300k");
    expect(replies[0].card?.name).toBe("lẩu");
    expect(JSON.stringify([replies, await rows()])).not.toContain(answers.foreignName.expense.name);
  });

  it("a date saves the expense on that day", async () => {
    const { mate, rows } = await world();
    fetchMock.mockResolvedValue(respond(200, answers.addExpense));
    const [reply] = await mate.submit("Bình trả ăn tối 200k 300k");
    expect(reply.card?.date).toBe("2026-12-22");
    expect(toLocalDate(new Date((await rows())[0].occurred_at))).toBe("2026-12-22");
  });
});
