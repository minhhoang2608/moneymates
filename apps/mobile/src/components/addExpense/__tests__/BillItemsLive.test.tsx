import { QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";

import { AddExpenseSheet } from "../AddExpenseSheet";
import { MULTIPART_TIMEOUT_MS } from "@/api/constants";
import { configureDeviceIdStore } from "@/api/deviceId";
import { queryClient } from "@/api/QueryProvider";
import { createAppSettingRepository, createGroupExpenseRepository, createGroupRepository } from "@/db/repositories";
import { transactions } from "@/db/schema";
import type { AnyDb } from "@/db/seed";
import { createE2eBillImageSource } from "@/e2e/bill";
import { BILL_PRIVACY_KEY } from "@/lib/bill/constants";
import { setBillImageSource } from "@/lib/bill/imageSource";
import { useAddExpenseDraft } from "@/stores/addExpenseDraft";
import { setup } from "@/testing/repoTestUtils";

import fixture from "../../../../e2e/fixtures/bill.json";

jest.mock("@/theme/ThemeProvider", () => ({ useTheme: () => require("@/theme/tokens").tokensFor("light") }));
jest.mock("@/lib/photoPicker", () => ({ persistAttachment: (uri: string) => uri }));
jest.mock("expo-camera", () => ({
  CameraView: () => null,
  Camera: {
    getCameraPermissionsAsync: jest.fn(async () => ({ granted: true, canAskAgain: true })),
    requestCameraPermissionsAsync: jest.fn(async () => ({ granted: true, canAskAgain: true })),
  },
}));
jest.setTimeout(20000);

const answer = (status: number, body: unknown) => ({ ok: status < 400, status, json: async () => body });
const parseBill = jest.fn();
const fetchMock = jest.fn(async (url: string) =>
  url.endsWith("/ai/parse-bill")
    ? parseBill()
    : answer(200, { ai_enabled: true, ai_parse_text: true, ai_parse_bill: true }),
);
const realFetch = global.fetch;

beforeEach(() => {
  process.env.EXPO_PUBLIC_API_URL = "https://api.test";
  process.env.EXPO_PUBLIC_APP_SECRET = "s3cret";
  delete process.env.EXPO_PUBLIC_E2E;
  configureDeviceIdStore({ get: async <T,>() => "device-1" as T, set: async () => undefined });
  fetchMock.mockClear();
  parseBill.mockReset();
  global.fetch = fetchMock as unknown as typeof fetch;
  queryClient.clear();
  setBillImageSource({ capture: jest.fn(), pick: async () => "file:///pick.jpg" });
  useAddExpenseDraft.getState().reset();
});
afterEach(() => {
  global.fetch = realFetch;
  delete process.env.EXPO_PUBLIC_API_URL;
  delete process.env.EXPO_PUBLIC_APP_SECRET;
  delete process.env.EXPO_PUBLIC_E2E;
  configureDeviceIdStore(null);
  setBillImageSource(null);
  queryClient.clear();
});

const press = (id: string) => fireEvent.press(screen.getByTestId(id));
const type = (id: string, text: string) => fireEvent.changeText(screen.getByTestId(id), text);

/** Opens the sheet on the real adapters (nothing is overridden) and picks a bill photo. */
async function pickBill() {
  const onClose = jest.fn();
  const s = setup(() => (
    <QueryClientProvider client={queryClient}>
      <AddExpenseSheet onClose={onClose} />
    </QueryClientProvider>
  ));
  const db = s.db as unknown as AnyDb;
  await createGroupRepository(db).createGroup({ name: "Đà Lạt", members: ["An"] });
  await createAppSettingRepository(db).set(BILL_PRIVACY_KEY, true);
  await s.mount();
  await waitFor(() => expect(screen.getAllByTestId(/^payer-/).length).toBeGreaterThan(1));
  await press("entry-mode-bill");
  await fireEvent.press(await screen.findByTestId("bill-pick"));
  return { db: s.db, onClose, expenses: createGroupExpenseRepository(db) };
}

const parseCalls = () => fetchMock.mock.calls.filter(([url]) => url.endsWith("/ai/parse-bill"));

/** Types one item by hand, uses the split and saves it. */
async function saveByHand({ db, onClose, expenses }: Awaited<ReturnType<typeof pickBill>>) {
  await press("bill-items-button");
  expect(screen.getByTestId("bill-items-empty")).toBeTruthy();
  await press("bill-item-add");
  await type("bill-item-name-0", "Lẩu");
  await type("bill-item-price-0", "300k");
  await press("bill-items-use");
  await type("note-input", "Ăn tối");
  await press("save-button");
  await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  const [row] = await db.select().from(transactions);
  expect(row).toMatchObject({ amount: 300_000, split_mode: "amount", note: "Ăn tối" });
  expect((await expenses.getBill(row.id))!.items.map((it) => it.name)).toEqual(["Lẩu"]);
}

describe("Chia theo món with the live API", () => {
  it("AC1: outside E2E mode the items, fee, tax and discount come from the server", async () => {
    parseBill.mockResolvedValue(
      answer(200, {
        ...fixture.response,
        amount: 118_000,
        items: [{ name: "Cơm tấm", amount: 110_000 }],
        service_fee: 10_000,
        tax: 8_000,
        discount: 10_000,
      }),
    );
    await pickBill();
    await screen.findByTestId("bill-photo-card");
    expect(parseCalls()).toHaveLength(1);
    expect(parseCalls()[0][0]).toBe("https://api.test/ai/parse-bill");
    await press("bill-items-button");
    expect(screen.getByTestId("bill-item-name-0").props.value).toBe("Cơm tấm");
    expect(
      ["serviceFee", "tax", "discount"].map((fee) => screen.getByTestId(`bill-fee-input-${fee}`).props.value),
    ).toEqual(["10.000đ", "8.000đ", "10.000đ"]);
    expect(screen.queryByTestId("bill-items-problem")).toBeNull();
  });

  it("AC1: E2E mode keeps the mock and never calls the server", async () => {
    process.env.EXPO_PUBLIC_E2E = "1";
    setBillImageSource(createE2eBillImageSource());
    await act(async () => undefined);
    const { parseBill: read } = require("@/api/parseBill") as typeof import("@/api/parseBill");
    expect((await read(fixture.image, ["Ăn uống"])).items).toEqual(fixture.response.items);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    [429, { error: "quota_exceeded" }, "Bạn đã dùng hết lượt AI hôm nay. Vui lòng nhập tay."],
    [503, { error: "ai_disabled" }, "Tính năng AI đang tắt. Vui lòng nhập tay."],
    [503, null, "AI tạm thời không phản hồi. Vui lòng thử lại sau."],
  ])("AC3: HTTP %i %j leaves the form editable and the items can be typed", async (status, body, message) => {
    parseBill.mockResolvedValue(answer(status, body));
    const ctx = await pickBill();
    expect(await screen.findByTestId("bill-notice")).toHaveTextContent(message);
    await saveByHand(ctx);
  });

  it("AC3: a timeout leaves the form editable and the items can be typed", async () => {
    const realSetTimeout = global.setTimeout;
    // Only the request's own timer fires early.
    const spy = jest
      .spyOn(global, "setTimeout")
      .mockImplementation(((fn: () => void, ms?: number, ...args: []) =>
        realSetTimeout(fn, ms === MULTIPART_TIMEOUT_MS ? 0 : ms, ...args)) as typeof setTimeout);
    try {
      parseBill.mockReturnValue(new Promise(() => undefined));
      const ctx = await pickBill();
      expect(await screen.findByTestId("bill-notice")).toHaveTextContent("Máy chủ phản hồi quá lâu. Vui lòng thử lại.");
      await saveByHand(ctx);
    } finally {
      spy.mockRestore();
    }
  });
});
