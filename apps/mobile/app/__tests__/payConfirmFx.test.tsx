import * as safeArea from "react-native-safe-area-context";
import { fireEvent, renderRouter, screen, waitFor } from "expo-router/testing-library";

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import qr from "../../e2e/fixtures/qr.json";
import {
  createAppSettingRepository,
  createCategoryRepository,
  createHandOffMemoryRepository,
  createPaymentAppPrefsRepository,
  createGroupRepository,
  createTransactionRepository,
} from "@/db/repositories";
import type { AnyDb } from "@/db/seed";
import { useToast } from "@/stores/toast";
import { openTestDb } from "@/db/testing/testDb";
import { setHapticsEnabled } from "@/lib/haptics";
import { generateVietQr, hasValidCrc, parseVietQr } from "@/lib/vietqr";
import { scanResultToRoute } from "@/lib/vietqr/scanRoute";

jest.mock("@expo-google-fonts/inter", () => ({ useFonts: () => [true, null] }));
jest.mock("@/db/DatabaseProvider", () => ({
  DatabaseProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@/db/client", () => {
  const db = new Proxy({}, { get: (_t, key) => (global.__PAY_TEST_DB__ as never)[key] });
  return { db };
});
// The hidden transfer image: expose the VietQR payload it encodes (the real SVG is covered in QrImageTemplate.test).
jest.mock("@/components/share/QrImageTemplate", () => {
  const { View } = require("react-native");
  const { buildQrImageContent } = require("@/lib/share/qrTemplate");
  return {
    QrImageTemplate: ({ getRef, ...props }: { getRef?: (r: unknown) => void }) => {
      getRef?.({ toDataURL: (cb: (d: string) => void) => cb("BASE64PNG") });
      return <View testID="qr-svg" value={buildQrImageContent(props as never).payload} templateProps={props} />;
    },
  };
});
const mockHandOff = jest.fn();
jest.mock("@/lib/payConfirm/handOffDeps", () => ({
  makeHandOff: jest.fn(
    () =>
      (...args: unknown[]) =>
        mockHandOff(...args),
  ),
}));

declare global {
  var __PAY_TEST_DB__: object;
}

const testDb = () => global.__PAY_TEST_DB__ as unknown as AnyDb;

const fetchMock = jest.fn(() => {
  throw new Error("network disabled");
});
const original = global.fetch;
beforeAll(() => {
  global.fetch = fetchMock as unknown as typeof fetch;
});
afterAll(() => {
  global.fetch = original;
  expect(fetchMock).not.toHaveBeenCalled(); // AC6
});

const urlFor = (text: string) => {
  const r = scanResultToRoute(text);
  if (!r.ok) throw new Error("expected ok");
  return `/pay-confirm?${new URLSearchParams(r.href.params).toString()}`;
};

const qrOf = (amount: number) => {
  const p = parseVietQr(qr.dynamic);
  if (p.kind !== "vietqr") throw new Error("bad fixture");
  return generateVietQr({ bankBin: p.bankBin, account: p.account, name: p.name, message: p.message, amount });
};

async function seed(currency: string, exchange_rate: number | null, name = "Bangkok") {
  return createGroupRepository(testDb()).createGroup({ name, members: ["An", "Bình"], currency, exchange_rate });
}

describe("pay-confirm in a foreign group (#906)", () => {
  beforeEach(() => {
    useToast.getState().hide();
    jest.clearAllMocks();
    mockHandOff.mockReset();
    mockHandOff.mockImplementation(async () => ({ opened: true }));
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "mm-payfx-")), "test.db");
    global.__PAY_TEST_DB__ = openTestDb(file).db;
  });

  it("AC1: 260.000đ in USD at 26.000 saves 1000 cents and hands off 260000", async () => {
    await seed("USD", 260_000_000);
    await renderRouter("./app", { initialUrl: urlFor(qrOf(260000)) });
    expect(screen.queryByTestId("pay-rate-input")).toBeNull();
    await fireEvent.press(await screen.findByTestId("pay-submit"));
    await waitFor(() => expect(mockHandOff).toHaveBeenCalledTimes(1));
    expect(jest.mocked(mockHandOff).mock.calls[0][1]).toMatchObject({ amount: 260000 });
    const rows = await createTransactionRepository(testDb()).list();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ amount: 1000, currency: "USD" });
  });

  it("AC2: a group without a rate asks for it, then saves it before the expense", async () => {
    const g = await seed("USD", null);
    await renderRouter("./app", { initialUrl: urlFor(qrOf(260000)) });
    const input = await screen.findByTestId("pay-rate-input");
    expect(screen.getByTestId("pay-submit").props.accessibilityState.disabled).toBe(true);
    await fireEvent.changeText(input, "abc");
    expect(screen.getByTestId("pay-submit").props.accessibilityState.disabled).toBe(true);
    await fireEvent.changeText(input, "26.000");
    expect(screen.getByTestId("pay-submit").props.accessibilityState.disabled).toBe(false);
    await fireEvent.press(screen.getByTestId("pay-submit"));
    await waitFor(() => expect(mockHandOff).toHaveBeenCalledTimes(1));
    expect((await createGroupRepository(testDb()).getGroup(g.id)).exchange_rate).toBe(260_000_000);
    const rows = await createTransactionRepository(testDb()).list();
    expect(rows[0]).toMatchObject({ amount: 1000, currency: "USD" });
  });

  it("AC3: 100.000đ at 1 JPY = 170,5đ saves 587 and hands off 100000", async () => {
    await seed("JPY", 1_705_000, "Tokyo");
    await renderRouter("./app", { initialUrl: urlFor(qrOf(100000)) });
    await fireEvent.press(await screen.findByTestId("pay-submit"));
    await waitFor(() => expect(mockHandOff).toHaveBeenCalledTimes(1));
    expect(jest.mocked(mockHandOff).mock.calls[0][1]).toMatchObject({ amount: 100000 });
    const rows = await createTransactionRepository(testDb()).list();
    expect(rows[0]).toMatchObject({ amount: 587, currency: "JPY" });
  });

  it("AC4: a VND group shows no rate field and saves 55.000 in one tap", async () => {
    await seed("VND", null, "Nhóm VND");
    await renderRouter("./app", { initialUrl: urlFor(qr.dynamic) });
    await screen.findByTestId("pay-submit");
    expect(screen.queryByTestId("pay-rate-input")).toBeNull();
    await fireEvent.press(screen.getByTestId("pay-submit"));
    await waitFor(() => expect(mockHandOff).toHaveBeenCalledTimes(1));
    const rows = await createTransactionRepository(testDb()).list();
    expect(rows[0]).toMatchObject({ amount: 55000, currency: "VND" });
  });
});
