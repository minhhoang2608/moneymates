import { ApiError } from "@/api/errors";
import type { MateAiAnswer } from "@/api/mate";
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
import { createMateExpense, MATE_SLOW_MS, type MateReply } from "..";

const HARD = "ăn tối 200k 300k";

async function world() {
  const db = openTestDb().db as unknown as AnyDb;
  const groups = createGroupRepository(db);
  const group = await groups.createGroup({ name: "Đà Lạt", members: ["An", "Bình"] });
  const calls = { onSlow: jest.fn<void, [MateReply]>(), onSlowEnd: jest.fn(), openManual: jest.fn() };
  const ai = { signal: undefined as AbortSignal | undefined, settle: (_: MateAiAnswer) => {} };
  const mate = createMateExpense({
    repos: {
      groups,
      transactions: createTransactionRepository(db),
      groupExpenses: createGroupExpenseRepository(db),
      categories: createCategoryRepository(db),
      settlements: createSettlementRepository(db),
    },
    now: () => new Date(2026, 11, 23, 19, 30),
    isOnline: () => true,
    askAi: (_body, opts) =>
      new Promise<MateAiAnswer>((resolve, reject) => {
        ai.signal = opts?.signal;
        ai.settle = resolve;
        opts?.signal?.addEventListener("abort", () => reject(new ApiError("cancelled")));
      }),
    currentGroupId: async () => group.id,
    selectGroup: async () => {},
    pickGroup: async () => null,
    createGroup: jest.fn(),
    onSaved: jest.fn(),
    ...calls,
  });
  return { mate, group, calls, ai, rows: () => db.select().from(transactions) };
}

/** Lets the sentence reach the AI request (database reads come first). */
const reachAi = async (ai: { signal?: AbortSignal }) => {
  for (let i = 0; i < 200 && !ai.signal; i++) await jest.advanceTimersByTimeAsync(0);
};

beforeEach(() =>
  jest.useFakeTimers({ doNotFake: ["setImmediate", "nextTick", "queueMicrotask", "Date", "performance"] }),
);
afterEach(() => jest.useRealTimers());

describe("the 4 s state", () => {
  it("shows nothing at 3.9 s and says it is still thinking once at 4 s", async () => {
    const w = await world();
    const done = w.mate.submit(HARD);
    await reachAi(w.ai);
    await jest.advanceTimersByTimeAsync(MATE_SLOW_MS - 100);
    expect(w.calls.onSlow).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(100);
    expect(w.calls.onSlow).toHaveBeenCalledTimes(1);
    const slow = w.calls.onSlow.mock.calls[0][0];
    expect(slow.text).toBe("Mình vẫn đang nghĩ, chờ mình chút nhé…");
    expect(slow.actions?.map((a) => a.label)).toEqual(["Huỷ", "Nhập tay"]);
    w.ai.settle(answers.addExpenseNulls as MateAiAnswer);
    await done;
    expect(w.calls.onSlowEnd).toHaveBeenCalledTimes(1);
  });

  it("a fast answer never shows it", async () => {
    const w = await world();
    const done = w.mate.submit(HARD);
    await reachAi(w.ai);
    w.ai.settle(answers.addExpenseNulls as MateAiAnswer);
    const [reply] = await done;
    expect(reply.card).toBeTruthy();
    await jest.advanceTimersByTimeAsync(MATE_SLOW_MS * 2);
    expect(w.calls.onSlow).not.toHaveBeenCalled();
  });

  it("Huỷ aborts the request, saves nothing and says so", async () => {
    const w = await world();
    const done = w.mate.submit(HARD);
    await reachAi(w.ai);
    await jest.advanceTimersByTimeAsync(MATE_SLOW_MS);
    await w.calls.onSlow.mock.calls[0][0].actions![0].run();
    expect(w.ai.signal?.aborted).toBe(true);
    expect((await done).map((r) => r.text)).toEqual(["Đã huỷ."]);
    expect(await w.rows()).toHaveLength(0);
    expect(w.calls.onSlowEnd).toHaveBeenCalled();
  });

  it("Nhập tay opens the form at once, aborts the request and adds no reply", async () => {
    const w = await world();
    const done = w.mate.submit(HARD);
    await reachAi(w.ai);
    await jest.advanceTimersByTimeAsync(MATE_SLOW_MS);
    await w.calls.onSlow.mock.calls[0][0].actions![1].run();
    expect(w.calls.openManual).toHaveBeenCalledWith(HARD, w.group.id);
    expect(w.ai.signal?.aborted).toBe(true);
    expect(await done).toEqual([]);
    expect(await w.rows()).toHaveLength(0);
  });
});
