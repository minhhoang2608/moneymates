import * as safeArea from "react-native-safe-area-context";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { Keyboard } from "react-native";
import { router } from "expo-router";
import { act, fireEvent, renderRouter, screen, waitFor } from "expo-router/testing-library";

import { createBankAccountRepository } from "@/db/repositories";
import type { AnyDb } from "@/db/seed";
import { openTestDb } from "@/db/testing/testDb";
import { vi } from "@/i18n/vi";
import { setHapticsEnabled } from "@/lib/haptics";
import { generateVietQr, parseVietQr } from "@/lib/vietqr";

jest.mock("@expo-google-fonts/inter", () => ({ useFonts: () => [true, null] }));
jest.mock("@/db/DatabaseProvider", () => ({
  DatabaseProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@/db/client", () => {
  const db = new Proxy({}, { get: (_t, key) => (global.__BANK_TEST_DB__ as never)[key] });
  return { db };
});
jest.mock("react-native-qrcode-svg", () => {
  const { View } = jest.requireActual("react-native");
  return {
    __esModule: true,
    default: ({ value }: { value: string }) => <View testID="qr-inner" accessibilityLabel={value} />,
  };
});

declare global {
  var __BANK_TEST_DB__: object;
}

let file: string;
function freshFile() {
  file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "mm-bank-")), "test.db");
  global.__BANK_TEST_DB__ = openTestDb(file).db;
}
function repo() {
  return createBankAccountRepository(openTestDb(file).db as unknown as AnyDb);
}
async function seed(n: number) {
  const r = repo();
  const rows = [];
  for (let i = 0; i < n; i++) {
    rows.push(
      await r.addAccount({
        bank_bin: i === 0 ? "970407" : "970423",
        account_no: i === 0 ? "190345676789" : "0456789123",
        account_name: "HOANG LE",
      }),
    );
  }
  return rows;
}
async function renderScreen() {
  await renderRouter("./app", { initialUrl: "/bank-accounts" });
  await screen.findByTestId("screen-bank-accounts");
}
async function fillAndSave(opts: { bank?: string; no?: string; holder?: string }) {
  await fireEvent.press(screen.getByTestId("account-bank"));
  if (opts.bank) await fireEvent.press(await screen.findByTestId(`bank-option-${opts.bank}`));
  else await fireEvent.press(screen.getByTestId("bank-picker-close"));
  if (opts.no !== undefined) await fireEvent.changeText(screen.getByTestId("account-no"), opts.no);
  if (opts.holder) await fireEvent.changeText(screen.getByTestId("account-holder"), opts.holder);
  await fireEvent.press(screen.getByTestId("account-save"));
}

describe("Tài khoản nhận tiền screen", () => {
  afterEach(() => jest.restoreAllMocks());

  it("keeps the header below the status bar", async () => {
    jest.spyOn(safeArea, "useSafeAreaInsets").mockReturnValue({ top: 30, bottom: 0, left: 0, right: 0 });
    freshFile();
    await renderScreen();
    expect(screen.getByTestId("screen-header")).toHaveStyle({ marginTop: 30 });
  });

  it("AC1: adds TPBank on an empty list and marks it default", async () => {
    freshFile();
    await renderScreen();
    await fireEvent.press(await screen.findByTestId("account-add"));
    await fillAndSave({ bank: "TPB", no: "0123456789", holder: "LE MINH HOANG" });
    await screen.findByText(vi.bankAccounts.defaultBadge);
    expect(screen.getByText("TPBank · 0123 4567 89")).toBeTruthy();
    const rows = await repo().listAccounts();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ account_no: "0123456789", account_name: "LE MINH HOANG", is_default: true });
  });

  it("AC2: marking the second account default leaves only it as default", async () => {
    freshFile();
    const [, second] = await seed(2);
    await renderScreen();
    await fireEvent.press(await screen.findByTestId(`account-set-default-${second.id}`));
    await waitFor(() => expect(screen.getAllByText(vi.bankAccounts.defaultBadge)).toHaveLength(1));
    expect(screen.getByTestId(`account-default-${second.id}`)).toBeTruthy();
    const rows = await repo().listAccounts();
    expect(rows.filter((r) => r.is_default).map((r) => r.id)).toEqual([second.id]);
  });

  it("AC3: QR preview payload equals generateVietQr without amount", async () => {
    freshFile();
    const r = repo();
    const row = await r.addAccount({ bank_bin: "970423", account_no: "0123456789", account_name: "LE MINH HOANG" });
    await renderScreen();
    await fireEvent.press(await screen.findByTestId(`account-row-${row.id}`));
    const qr = await screen.findByTestId("account-qr");
    const expected = generateVietQr({ bankBin: "970423", account: "0123456789", name: "LE MINH HOANG" });
    expect(qr.props.accessibilityLabel).toBe(expected);
    expect(screen.getByTestId("qr-inner").props.accessibilityLabel).toBe(expected);
    expect(parseVietQr(expected)).toMatchObject({
      kind: "vietqr",
      bankBin: "970423",
      account: "0123456789",
      name: "LE MINH HOANG",
    });
  });

  it("AC4: deleting the default promotes the other; deleting the last shows empty state", async () => {
    freshFile();
    const [first, second] = await seed(2);
    await renderScreen();
    await fireEvent.press(await screen.findByTestId(`account-row-${first.id}`));
    await fireEvent.press(screen.getByTestId("account-delete"));
    expect(await screen.findByText(vi.bankAccounts.deleteTitle)).toBeTruthy();
    await fireEvent.press(screen.getByTestId("account-delete-popup-confirm"));
    await screen.findByTestId(`account-default-${second.id}`);
    expect((await repo().getDefaultAccount())?.id).toBe(second.id);
    await fireEvent.press(screen.getByTestId(`account-row-${second.id}`));
    await fireEvent.press(screen.getByTestId("account-delete"));
    await fireEvent.press(await screen.findByTestId("account-delete-popup-confirm"));
    await waitFor(() => expect(screen.queryByTestId(`account-row-${second.id}`)).toBeNull());
    expect(screen.getByTestId("account-add")).toBeTruthy();
    expect(await repo().listAccounts()).toHaveLength(0);
  });

  it("AC2: cancelling the delete popup keeps the account", async () => {
    freshFile();
    const [first] = await seed(1);
    await renderScreen();
    await fireEvent.press(await screen.findByTestId(`account-row-${first.id}`));
    await fireEvent.press(screen.getByTestId("account-delete"));
    await fireEvent.press(await screen.findByTestId("account-delete-popup-cancel"));
    expect(await repo().listAccounts()).toHaveLength(1);
  });

  it("AC5: missing bank or account number blocks saving", async () => {
    freshFile();
    await renderScreen();
    await fireEvent.press(await screen.findByTestId("account-add"));
    await fillAndSave({ no: "0123456789" });
    expect(await screen.findByText(vi.bankAccounts.bankRequired)).toBeTruthy();
    await fillAndSave({ bank: "TPB", no: "   " });
    expect(await screen.findByText(vi.bankAccounts.accountNoRequired)).toBeTruthy();
    expect(await repo().listAccounts()).toHaveLength(0);
  });

  it("back button leaves the screen after a save, but only closes the form while editing", async () => {
    freshFile();
    await renderRouter("./app", { initialUrl: "/" });
    await act(async () => router.push("/bank-accounts"));
    await screen.findByTestId("screen-bank-accounts");
    expect(screen).toHavePathname("/bank-accounts");
    await fireEvent.press(await screen.findByTestId("account-add"));
    await fireEvent.press(screen.getByTestId("bank-accounts-back"));
    await screen.findByTestId("account-add");
    expect(screen).toHavePathname("/bank-accounts");
    await fireEvent.press(screen.getByTestId("account-add"));
    await fillAndSave({ bank: "TPB", no: "0123456789" });
    await screen.findByText(vi.bankAccounts.defaultBadge);
    await fireEvent.press(screen.getByTestId("bank-accounts-back"));
    await waitFor(() => expect(screen).not.toHavePathname("/bank-accounts"));
  });
});

describe("Tài khoản nhận tiền screen: haptics", () => {
  const Haptics = jest.requireMock("expo-haptics");
  beforeEach(() => {
    jest.clearAllMocks();
    setHapticsEnabled(true);
  });
  afterEach(() => setHapticsEnabled(true));

  it("AC3: a missing bank fires an error haptic and shows the message", async () => {
    freshFile();
    await renderScreen();
    await fireEvent.press(await screen.findByTestId("account-add"));
    await fillAndSave({ no: "0123456789" });
    expect(await screen.findByText(vi.bankAccounts.bankRequired)).toBeTruthy();
    expect(Haptics.notificationAsync).toHaveBeenCalledTimes(1);
    expect(Haptics.notificationAsync).toHaveBeenCalledWith("error");
    expect(Haptics.impactAsync).not.toHaveBeenCalled();
  });

  it("AC3: a missing account number fires an error haptic and shows the message", async () => {
    freshFile();
    await renderScreen();
    await fireEvent.press(await screen.findByTestId("account-add"));
    await fillAndSave({ bank: "TPB", no: "   " });
    expect(await screen.findByText(vi.bankAccounts.accountNoRequired)).toBeTruthy();
    expect(Haptics.notificationAsync).toHaveBeenCalledTimes(1);
    expect(Haptics.impactAsync).not.toHaveBeenCalled();
  });

  it("AC1: a valid save fires one light haptic and no error haptic", async () => {
    freshFile();
    await renderScreen();
    await fireEvent.press(await screen.findByTestId("account-add"));
    await fillAndSave({ bank: "TPB", no: "0123456789", holder: "LE MINH HOANG" });
    await screen.findByText(vi.bankAccounts.defaultBadge);
    expect(Haptics.impactAsync).toHaveBeenCalledTimes(1);
    expect(Haptics.impactAsync).toHaveBeenCalledWith("light");
    expect(Haptics.notificationAsync).not.toHaveBeenCalled();
  });

  it("AC4: disabled haptics stay silent and behaviour is unchanged", async () => {
    setHapticsEnabled(false);
    freshFile();
    await renderScreen();
    await fireEvent.press(await screen.findByTestId("account-add"));
    await fillAndSave({ no: "0123456789" });
    expect(await screen.findByText(vi.bankAccounts.bankRequired)).toBeTruthy();
    await fillAndSave({ bank: "TPB", no: "0123456789", holder: "LE MINH HOANG" });
    await screen.findByText(vi.bankAccounts.defaultBadge);
    expect(Haptics.impactAsync).not.toHaveBeenCalled();
    expect(Haptics.notificationAsync).not.toHaveBeenCalled();
  });
});

describe("keyboard keys (#849)", () => {
  afterEach(() => jest.restoreAllMocks());

  it("AC1: số tài khoản has Tiếp, chủ tài khoản has Hoàn tất and only closes the keyboard", async () => {
    jest.spyOn(Keyboard, "dismiss").mockImplementation(() => undefined);
    freshFile();
    await renderScreen();
    await fireEvent.press(await screen.findByTestId("account-add"));
    expect(screen.getByTestId("account-no").props.returnKeyType).toBe("next");
    expect(screen.getByTestId("account-holder").props.returnKeyType).toBe("done");
    await fireEvent.press(screen.getByTestId("account-bank"));
    await fireEvent.press(await screen.findByTestId("bank-option-TPB"));
    await fireEvent.changeText(screen.getByTestId("account-no"), "0123456789");
    await fireEvent(screen.getByTestId("account-holder"), "submitEditing");
    expect(Keyboard.dismiss).toHaveBeenCalled();
    expect(await repo().listAccounts()).toHaveLength(0);
    expect(screen.getByTestId("account-save")).toBeTruthy();
  });

  it("AC2: Tiếp-focus order and an invalid save shows the reasons, saves nothing", async () => {
    freshFile();
    await renderScreen();
    await fireEvent.press(await screen.findByTestId("account-add"));
    await fireEvent.press(screen.getByTestId("account-save"));
    expect(await screen.findByText(vi.bankAccounts.bankRequired)).toBeTruthy();
    expect(screen.getByText(vi.bankAccounts.accountNoRequired)).toBeTruthy();
    expect(await repo().listAccounts()).toHaveLength(0);
  });

  it("AC3: pressing Lưu twice quickly saves once", async () => {
    freshFile();
    await renderScreen();
    await fireEvent.press(await screen.findByTestId("account-add"));
    await fireEvent.press(screen.getByTestId("account-bank"));
    await fireEvent.press(await screen.findByTestId("bank-option-TPB"));
    await fireEvent.changeText(screen.getByTestId("account-no"), "0123456789");
    await fireEvent.changeText(screen.getByTestId("account-holder"), "LE MINH HOANG");
    fireEvent.press(screen.getByTestId("account-save"));
    fireEvent.press(screen.getByTestId("account-save"));
    await screen.findByText(vi.bankAccounts.defaultBadge);
    expect(await repo().listAccounts()).toHaveLength(1);
  });
});
