import { clearE2eApiFixtures } from "@/e2e/apiAdapter";
import { registerE2eParseTextFixtures } from "@/e2e/parseTextFixtures";

import fixture from "../../../e2e/fixtures/parse-text.json";
import { configureDeviceIdStore } from "../deviceId";
import { parseText } from "../parseText";

const { contract } = fixture;
const fetchMock = jest.fn();
const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body });
const lower = (h: Record<string, string>) =>
  Object.fromEntries(Object.entries(h).map(([k, v]) => [k.toLowerCase(), v]));
const sentBody = () => JSON.parse(fetchMock.mock.calls[0][1].body as string);
const keys = (v: object) => Object.keys(v).sort();
const CATEGORIES = ["Ăn uống", "Di chuyển", "Khác"];
const MEMBERS = ["Tôi", "An"];

beforeEach(() => {
  configureDeviceIdStore({ get: async () => null, set: async () => {} });
  process.env.EXPO_PUBLIC_API_URL = "https://api.test";
  process.env.EXPO_PUBLIC_APP_SECRET = "s3cret";
  delete process.env.EXPO_PUBLIC_E2E;
  fetchMock.mockReset().mockResolvedValue(ok(fixture.responseVnd));
  global.fetch = fetchMock as unknown as typeof fetch;
});
afterEach(() => {
  delete process.env.EXPO_PUBLIC_API_URL;
  delete process.env.EXPO_PUBLIC_APP_SECRET;
  delete process.env.EXPO_PUBLIC_E2E;
  clearE2eApiFixtures();
  configureDeviceIdStore(null);
});

describe("AC1: live adapter outside E2E, mock in E2E", () => {
  it("a VND group posts the legacy request with the device id and the app secret", async () => {
    await parseText("xăng 200k", CATEGORIES, MEMBERS, { currency: "VND", decimals: 0 });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`https://api.test${contract.path}`);
    expect(init.method).toBe("POST");
    const h = lower(init.headers);
    for (const name of contract.headers) expect(h[name.toLowerCase()]).toBeTruthy();
    expect(keys(sentBody())).toEqual([...contract.requestKeys].sort());
  });

  it("a USD group also sends currency and decimals", async () => {
    await parseText("taxi 12,5", CATEGORIES, MEMBERS, { currency: "USD", decimals: 2 });
    expect(keys(sentBody())).toEqual([...contract.currencyRequestKeys].sort());
    expect(sentBody()).toMatchObject({ currency: "USD", decimals: 2 });
  });

  it("E2E mode never reaches the network", async () => {
    process.env.EXPO_PUBLIC_E2E = "1";
    registerE2eParseTextFixtures();
    const res = await parseText("taxi 12,5", CATEGORIES, MEMBERS, { currency: "USD", decimals: 2 });
    expect(res.amount).toBe(1250);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("AC2: the fixtures match the response shape", () => {
  it("the answers come out of parseText unchanged", async () => {
    for (const res of [fixture.responseVnd, fixture.responseUsd, fixture.responseOther]) {
      fetchMock.mockResolvedValue(ok(res));
      expect(await parseText("x", CATEGORIES, MEMBERS, { currency: "USD", decimals: 2 })).toEqual(res);
    }
  });

  it("each fixture has exactly the contract keys", () => {
    expect(keys(fixture.responseVnd)).toEqual([...contract.responseKeys].sort());
    expect(keys(fixture.responseUsd)).toEqual([...contract.currencyResponseKeys].sort());
    expect(keys(fixture.responseOther)).toEqual([...contract.currencyResponseKeys].sort());
    expect(fixture.responseOther.amount).toBeNull();
    expect(Number.isInteger(fixture.responseUsd.amount)).toBe(true);
  });

  it("the E2E mock answers with the same keys as the real server", async () => {
    process.env.EXPO_PUBLIC_E2E = "1";
    registerE2eParseTextFixtures();
    const res = await parseText("taxi 12,5", CATEGORIES, MEMBERS, { currency: "USD", decimals: 2 });
    expect(keys(res)).toEqual(keys(fixture.responseUsd));
  });
});
