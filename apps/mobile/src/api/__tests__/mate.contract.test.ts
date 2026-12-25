import { registerE2eMateFixtures } from "@/e2e/mateFixtures";
import { clearE2eApiFixtures } from "@/e2e/apiAdapter";
import answers from "@/lib/mate/__fixtures__/answers.json";
import currencyAnswers from "@/lib/mate/__fixtures__/answersCurrency.json";
import contract from "@/lib/mate/__fixtures__/contract.json";

import { configureDeviceIdStore } from "../deviceId";
import { askMate, MATE_LIMITS, MATE_QUERY_TYPES, MATE_TIMEOUT_MS, readMateAnswer } from "../mate";

const fetchMock = jest.fn();
const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body });
const REQUEST = { sentence: "ăn tối 200k 300k", categories: ["Ăn uống", "Khác"], members: ["Tôi", "An"] };
const sentBody = () => JSON.parse(fetchMock.mock.calls[0][1].body as string);

beforeEach(() => {
  configureDeviceIdStore({ get: async () => null, set: async () => {} });
  process.env.EXPO_PUBLIC_API_URL = "https://api.test";
  process.env.EXPO_PUBLIC_APP_SECRET = "s3cret";
  delete process.env.EXPO_PUBLIC_E2E;
  fetchMock.mockReset().mockResolvedValue(ok(answers.refuse));
  global.fetch = fetchMock as unknown as typeof fetch;
});
afterEach(() => {
  delete process.env.EXPO_PUBLIC_API_URL;
  delete process.env.EXPO_PUBLIC_APP_SECRET;
  delete process.env.EXPO_PUBLIC_E2E;
  clearE2eApiFixtures();
  configureDeviceIdStore(null);
});

const keys = (v: object) => Object.keys(v).sort();

/** Why a fixture is not a possible `/ai/mate` answer; empty when it is. The API test checks the same file. */
function problems(raw: unknown): string[] {
  const a = raw as Record<string, unknown>;
  if (!contract.intents.includes(a.intent as string)) return ["intent"];
  if (a.intent === "refuse") return keys(a).join() === "intent" ? [] : ["extra keys"];
  if (a.intent === "query") {
    const q = a.query as Record<string, unknown>;
    if (keys(a).join() !== "intent,query" || keys(q).join() !== "type") return ["extra keys"];
    return contract.queryTypes.includes(q.type as string) ? [] : ["type"];
  }
  const e = a.expense as Record<string, unknown>;
  if (keys(a).join() !== "expense,intent") return ["extra keys"];
  if (keys(e).join() !== [...contract.expenseKeys].sort().join()) return ["expense keys"];
  // The client rebuilds the answer field by field, so a wrong type or format turns into a refusal here.
  return JSON.stringify(readMateAnswer(raw)) === JSON.stringify(raw) ? [] : ["values"];
}

describe("AC1: live adapter outside E2E, mock in E2E", () => {
  it("posts the contract request with the device id and the app secret", async () => {
    await askMate(REQUEST);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`https://api.test${contract.path}`);
    expect(init.method).toBe("POST");
    for (const h of contract.headers) expect(init.headers[h]).toBeTruthy();
    expect(keys(sentBody())).toEqual([...contract.requestKeys].sort());
    expect(sentBody()).toEqual(REQUEST);
  });

  it("E2E mode answers from the fixture and never reaches the network", async () => {
    process.env.EXPO_PUBLIC_E2E = "1";
    registerE2eMateFixtures();
    expect(await askMate(REQUEST)).toEqual(answers.addExpenseNulls);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("AC2: the fixtures match the response shape", () => {
  it.each(Object.entries(answers))("%s", (_name, raw) => {
    expect(problems(raw)).toEqual([]);
  });

  const e = answers.addExpense.expense;
  it.each([
    ["an unknown intent", { intent: "chat" }],
    ["free text beside the intent", { intent: "refuse", text: "Xin chào" }],
    ["free text in the expense", { intent: "add_expense", expense: { ...e, note: "x" } }],
    ["a fractional amount", { intent: "add_expense", expense: { ...e, amount: 1000.5 } }],
    ["an amount as text", { intent: "add_expense", expense: { ...e, amount: "500k" } }],
    ["another date format", { intent: "add_expense", expense: { ...e, date: "22/12/2026" } }],
    ["a missing field", { intent: "add_expense", expense: { ...e, name: undefined } }],
    ["an unknown question", { intent: "query", query: { type: "weather" } }],
  ])("a fixture with %s would fail", (_name, raw) => {
    expect(problems(JSON.parse(JSON.stringify(raw)))).not.toEqual([]);
  });

  it("the client knows the same question types and limits", () => {
    expect([...MATE_QUERY_TYPES]).toEqual(contract.queryTypes);
    expect(MATE_LIMITS).toEqual(contract.limits);
  });
});

describe("request limits", () => {
  it("a large group sends 20 members, the ones named in the sentence first", async () => {
    const members = Array.from({ length: 30 }, (_, i) => `Bạn ${String.fromCharCode(65 + i)}x`).concat("Nguyễn Dũng");
    await askMate({ ...REQUEST, sentence: "dung trả lẩu 200k 300k", members });
    expect(sentBody().members).toHaveLength(20);
    expect(sentBody().members[0]).toBe("Nguyễn Dũng");
  });

  it("cuts what the server would refuse", async () => {
    await askMate({
      sentence: "a ".repeat(400),
      categories: ["", "x".repeat(101), ...Array.from({ length: 60 }, (_, i) => `c${i}`)],
      members: ["  ", "An"],
    });
    expect(sentBody().sentence).toHaveLength(300);
    expect(sentBody().categories).toHaveLength(50);
    expect(sentBody().categories[0]).toBe("c0");
    expect(sentBody().members).toEqual(["An"]);
  });

  it("waits longer than the 20 s the server may take", () => {
    expect(MATE_TIMEOUT_MS).toBeGreaterThan(20_000);
  });
});

describe("#902: group currency in the contract", () => {
  const withCurrency = { ...REQUEST, currency: "USD", decimals: 2 };

  it("sends currency and decimals only for a non-VND group", async () => {
    await askMate(withCurrency);
    expect(sentBody()).toMatchObject({ currency: "USD", decimals: 2 });
    fetchMock.mockClear();
    await askMate({ ...REQUEST, currency: "VND", decimals: 0 });
    expect(keys(sentBody())).toEqual([...contract.requestKeys].sort());
  });

  it("the request keys are the contract's", async () => {
    await askMate(withCurrency);
    expect(keys(sentBody())).toEqual([...contract.currencyRequestKeys].sort());
  });

  it.each(Object.entries(currencyAnswers))("live adapter keeps the real %s answer", async (_n, raw) => {
    fetchMock.mockResolvedValue(ok(raw));
    const got = await askMate(withCurrency);
    const { expense } = raw as { expense: { amount: number | null; other_currency: string | null } };
    expect(got).toMatchObject({ intent: "add_expense", expense: { amount: expense.amount } });
    expect(keys(expense)).toEqual([...contract.currencyExpenseKeys].sort());
    expect((got as { expense: { other_currency?: string } }).expense.other_currency ?? null).toBe(
      expense.other_currency,
    );
  });

  it("refuses a currency that is not a 3-letter code", () => {
    const e = currencyAnswers.usdAmount.expense;
    expect(readMateAnswer({ intent: "add_expense", expense: { ...e, currency: "dollar" } })).toEqual({
      intent: "refuse",
    });
  });

  it("E2E mock answer for a USD group passes the same guard as the real one", async () => {
    process.env.EXPO_PUBLIC_E2E = "1";
    registerE2eMateFixtures();
    const got = await askMate({ ...withCurrency, sentence: "lẩu 25" });
    expect(got).toMatchObject({ intent: "add_expense", expense: { amount: 2500 } });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("accepts amount null only with a 3-letter other_currency", () => {
    // The client drops the group's `currency` and a null `other_currency`.
    const rebuilt = (a: { expense: Record<string, unknown> }) => {
      const { currency: _c, ...rest } = a.expense;
      if (rest.other_currency === null) delete rest.other_currency;
      return { intent: "add_expense", expense: rest };
    };
    expect(readMateAnswer(currencyAnswers.otherCurrency)).toEqual(rebuilt(currencyAnswers.otherCurrency));
    expect(readMateAnswer(currencyAnswers.usdAmount)).toEqual(rebuilt(currencyAnswers.usdAmount));
    const bad = (expense: object) =>
      readMateAnswer({ intent: "add_expense", expense: { ...currencyAnswers.usdAmount.expense, ...expense } });
    expect(bad({ amount: null })).toEqual({ intent: "refuse" });
    expect(bad({ amount: null, other_currency: "euro" })).toEqual({ intent: "refuse" });
    expect(bad({ amount: 100, other_currency: "EUR" })).toEqual({ intent: "refuse" });
  });
});
