import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import Constants from "expo-constants";
import { Alert, StyleSheet } from "react-native";
import * as safeArea from "react-native-safe-area-context";
import { fireEvent, renderRouter, screen, waitFor, within, act } from "expo-router/testing-library";

import {
  createAppSettingRepository,
  createCustomCurrencyRepository,
  createMoneySourceRepository,
  createPaymentAppPrefsRepository,
  createPreferencesRepository,
  createTransactionRepository,
} from "@/db/repositories";
import type { AnyDb } from "@/db/seed";
import { openTestDb } from "@/db/testing/testDb";
import { useThemeStore } from "@/stores/theme";
import { darkColors, lightColors } from "@/theme/tokens";
import { catId, countLiveRows, seedHiddenRows } from "@/testing/repoTestUtils";

jest.mock("@expo-google-fonts/inter", () => ({ useFonts: () => [true, null] }));
jest.mock("@/db/DatabaseProvider", () => ({
  DatabaseProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@/db/client", () => {
  const db = new Proxy({}, { get: (_t, key) => (global.__SET_TEST_DB__ as never)[key] });
  return { db };
});
jest.mock("expo-constants", () => ({
  __esModule: true,
  default: { expoConfig: { version: "1.1.0", extra: { buildSha: "30d8407" } } },
}));

declare global {
  var __SET_TEST_DB__: object;
}

let file: string;
const fresh = () => openTestDb(file).db as unknown as AnyDb;

afterEach(() => jest.restoreAllMocks());

beforeEach(() => {
  file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "mm-set-")), "test.db");
  global.__SET_TEST_DB__ = openTestDb(file).db;
});

async function open() {
  const view = await renderRouter("./app", { initialUrl: "/settings" });
  await screen.findByTestId("screen-settings", {}, { timeout: 5000 });
  await screen.findByTestId("settings-payment-apps-row");
  return view;
}
const rowIds = () =>
  screen.getAllByTestId(/^settings-app-row-/).map((n) => n.props.testID.replace("settings-app-row-", ""));

describe("Cài đặt screen", () => {
  afterEach(() => jest.restoreAllMocks());

  it("keeps the header below the status bar", async () => {
    jest.spyOn(safeArea, "useSafeAreaInsets").mockReturnValue({ top: 30, bottom: 0, left: 0, right: 0 });
    await open();
    expect(screen.getByTestId("settings-header")).toHaveStyle({ paddingTop: 30, height: 94 });
  });

  it("AC1: the payment apps row shows the enabled count and opens the page", async () => {
    await createPaymentAppPrefsRepository(fresh()).setEnabledOrder(["mb", "tpb", "tcb", "momo"]);
    await open();
    await waitFor(() => expect(screen.getByText("4 đang bật ›")).toBeTruthy());
    await fireEvent.press(screen.getByTestId("settings-payment-apps-row"));
    expect(await screen.findByTestId("screen-payment-apps")).toBeTruthy();
  });

  it("AC3: the count follows the enabled apps", async () => {
    const repo = createPaymentAppPrefsRepository(fresh());
    await repo.setEnabledOrder(["mb", "tpb", "tcb", "momo"]);
    await repo.setEnabled("vcb", true);
    await open();
    await waitFor(() => expect(screen.getByText("5 đang bật ›")).toBeTruthy());
  });

  it("AC3: nothing mentions money sources", async () => {
    await open();
    expect(screen.queryByText(/Nguồn tiền/)).toBeNull();
    expect(screen.queryByTestId("settings-sources-row")).toBeNull();
    expect(screen.queryByTestId("settings-source-add")).toBeNull();
  });

  it("AC4: hidden money-source, income and personal rows do not crash Cài đặt and are not deleted", async () => {
    const db = fresh();
    await seedHiddenRows(db);
    const before = await countLiveRows(db);
    await open();
    expect(screen.queryByText(/Nguồn tiền/)).toBeNull();
    expect(await countLiveRows(fresh())).toEqual(before);
  });

  describe("#616 footer", () => {
    const expoConfig = Constants.expoConfig as { version?: string; extra?: Record<string, unknown> };
    const footerText = () => screen.getByTestId("settings-footer").props.children;

    afterEach(() => {
      expoConfig.extra = { buildSha: "30d8407" };
      useThemeStore.setState({ preference: "auto", hydrated: false });
    });

    it("AC1: shows the version and the short commit hash", async () => {
      await open();
      expect(footerText()).toBe("Dữ liệu chỉ lưu trên máy này · Phiên bản 1.1.0 (30d8407)");
    });

    it.each([
      ["an empty hash", { buildSha: "" }],
      ["no extra", undefined],
      ["an unsafe value", { buildSha: "/home/runner/work" }],
    ])("AC3, AC6: shows only the version with %s", async (_name, extra) => {
      expoConfig.extra = extra;
      await open();
      expect(footerText()).toBe("Dữ liệu chỉ lưu trên máy này · Phiên bản 1.1.0");
    });

    it.each([
      ["light", lightColors.textMuted],
      ["dark", darkColors.textMuted],
    ] as const)("AC4: matches the design in the %s theme", async (preference, color) => {
      useThemeStore.setState({ preference, hydrated: true });
      await open();
      expect(screen.getByTestId("settings-footer")).toHaveStyle({
        color,
        fontSize: 12,
        textAlign: "center",
        paddingTop: 8,
      });
    });

    it("AC4: the end of the page stays clear of the tab bar and its raised + button", async () => {
      await open();
      const scroll = screen.getByTestId("settings-scroll");
      // The bar sits below the screen in the layout, so only the "+" and the floating Mate button reach over the page.
      const styleOf = (id: string) => StyleSheet.flatten(screen.getByTestId(id).props.style);
      const plusTop = -styleOf("bottom-bar-plus").marginTop;
      const mateTop = styleOf("mate-button").bottom + styleOf("mate-button").height - styleOf("bottom-bar").height;
      expect(plusTop).toBeGreaterThan(0);
      expect(mateTop).toBeGreaterThan(plusTop);
      expect(StyleSheet.flatten(scroll.props.contentContainerStyle).paddingBottom).toBeGreaterThanOrEqual(mateTop);
      expect(within(screen.getByTestId("screen-settings")).queryByTestId("bottom-bar")).toBeNull();
    });
  });

  it("default currency: own currencies are listed with a pencil and picking one saves it", async () => {
    await createCustomCurrencyRepository(fresh()).addCurrency({ code: "LAK", name: "Kíp Lào", decimals: 0 });
    await open();
    await fireEvent.press(screen.getByTestId("settings-currency"));
    expect(await screen.findByText("Loại tiền tự thêm")).toBeTruthy();
    expect(screen.getByTestId("currency-edit-LAK")).toBeTruthy();
    expect(screen.queryByTestId("currency-edit-USD")).toBeNull();
    await fireEvent.press(screen.getByTestId("currency-own-LAK"));
    await waitFor(async () => expect(await createPreferencesRepository(fresh()).getDefaultCurrency()).toBe("LAK"));
    expect(screen.getByTestId("settings-currency-value").props.children).toBe("LAK ›");
  });

  it("default currency: deleting the unused default LAK falls back to VND", async () => {
    await createCustomCurrencyRepository(fresh()).addCurrency({ code: "LAK", name: "Kíp Lào", decimals: 0 });
    await createPreferencesRepository(fresh()).setDefaultCurrency("LAK");
    await open();
    await waitFor(() => expect(screen.getByTestId("settings-currency-value").props.children).toBe("LAK ›"));
    await fireEvent.press(screen.getByTestId("settings-currency"));
    await fireEvent.press(await screen.findByTestId("currency-edit-LAK"));
    await fireEvent.press(await screen.findByTestId("currency-edit-delete"));
    await fireEvent.press(await screen.findByTestId("currency-delete-confirm-confirm"));
    await waitFor(() => expect(screen.queryByTestId("currency-own-LAK")).toBeNull());
    await waitFor(() => expect(screen.getByTestId("settings-currency-value").props.children).toBe("VND ›"));
  });

  it("default currency: opens the picker, saves EUR and shows it", async () => {
    await open();
    expect(screen.getByTestId("settings-currency-value").props.children).toBe("VND ›");
    await fireEvent.press(screen.getByTestId("settings-currency"));
    await fireEvent.press(await screen.findByTestId("currency-option-EUR"));
    await waitFor(async () => expect(await createPreferencesRepository(fresh()).getDefaultCurrency()).toBe("EUR"));
    expect(screen.getByTestId("settings-currency-value").props.children).toBe("EUR ›");
  });

  it("non-autofill row: default, pick, persist", async () => {
    await open();
    expect(screen.getByText("Khi app không tự điền")).toBeTruthy();
    expect(screen.getByText("iOS · “Không lưu ảnh” = copy STK để dán")).toBeTruthy();
    await waitFor(() =>
      expect(screen.getByTestId("settings-non-autofill-value").props.children).toBe("Ảnh QR, tự xoá ›"),
    );
    await fireEvent.press(screen.getByTestId("settings-non-autofill-row"));
    expect(await screen.findByTestId("non-autofill-option-qr_image")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("non-autofill-option-no_image"));
    await waitFor(() =>
      expect(screen.getByTestId("settings-non-autofill-value").props.children).toBe("Không lưu ảnh ›"),
    );
    await waitFor(async () => expect(await createPreferencesRepository(fresh()).getNonAutofillMode()).toBe("no_image"));
  });

  it("non-autofill row shows the stored mode on open and can switch back", async () => {
    await createPreferencesRepository(fresh()).setNonAutofillMode("no_image");
    await open();
    await waitFor(() =>
      expect(screen.getByTestId("settings-non-autofill-value").props.children).toBe("Không lưu ảnh ›"),
    );
    await fireEvent.press(screen.getByTestId("settings-non-autofill-row"));
    await fireEvent.press(await screen.findByTestId("non-autofill-option-qr_image"));
    await waitFor(async () => expect(await createPreferencesRepository(fresh()).getNonAutofillMode()).toBe("qr_image"));
  });

  it("#527: has no auto-detect row, even with a stale auto_detect_transfers setting", async () => {
    await createAppSettingRepository(fresh()).set("auto_detect_transfers", true);
    await open();
    expect(screen.queryByText("Tự nhận biết chuyển khoản")).toBeNull();
    expect(screen.queryByTestId("settings-auto-detect-row")).toBeNull();
    expect(screen.queryByTestId("settings-auto-detect-toggle")).toBeNull();
    expect(screen.getByTestId("settings-non-autofill-row")).toBeTruthy();
  });

  it("AC5: the alert toggle persists", async () => {
    const view = await open();
    await waitFor(() =>
      expect(screen.getByTestId("settings-alert-toggle").props.accessibilityState.checked).toBe(true),
    );
    await fireEvent.press(screen.getByTestId("settings-alert-toggle"));
    await waitFor(async () => expect(await createPreferencesRepository(fresh()).getAlertOverLastMonth()).toBe(false));
    view.unmount();
    await open();
    await waitFor(() =>
      expect(screen.getByTestId("settings-alert-toggle").props.accessibilityState.checked).toBe(false),
    );
  });
});
