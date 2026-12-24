import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { sha256 } from "@noble/hashes/sha256";
import * as DocumentPicker from "expo-document-picker";
import { File } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { fireEvent, renderRouter, screen, waitFor } from "expo-router/testing-library";

import { queryClient } from "@/api/QueryProvider";
import {
  createAppSettingRepository,
  createBackupRepository,
  createGroupExpenseRepository,
  createGroupRepository,
} from "@/db/repositories";
import type { AnyDb } from "@/db/seed";
import { openTestDb } from "@/db/testing/testDb";
import * as fileIo from "@/lib/backup/fileIo";
import { buildBackup, FORMAT_VERSION } from "@/lib/backup";
import { useAppLock } from "@/stores/appLock";
import { useThemeStore } from "@/stores/theme";
import { useToast } from "@/stores/toast";
import { darkColors, lightColors } from "@/theme/tokens";
import { Platform, StyleSheet } from "react-native";
import { loadBackupSave } from "../../modules/backup-save";
import { kdfOverride } from "@/lib/backup/useBackupActions";

jest.mock("@expo-google-fonts/inter", () => ({ useFonts: () => [true, null] }));
jest.mock("@/db/DatabaseProvider", () => ({
  DatabaseProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@/db/client", () => {
  const db = new Proxy({}, { get: (_t, key) => (global.__SET_TEST_DB__ as never)[key] });
  return { db };
});
jest.mock("expo-constants", () => ({ __esModule: true, default: { expoConfig: { version: "9.9.9" } } }));

declare global {
  var __SET_TEST_DB__: object;
}

const PW = "matkhau123";
let file: string;
let sqlite: ReturnType<typeof openTestDb>["sqlite"];
let saveAs: jest.Mock;
const originalOS = Platform.OS;

beforeEach(() => {
  file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "mm-bks-")), "test.db");
  const t = openTestDb(file);
  sqlite = t.sqlite;
  global.__SET_TEST_DB__ = t.db;
  kdfOverride.iterations = 1000;
  queryClient.clear();
  useThemeStore.setState({ preference: "auto", hydrated: false });
  useAppLock.setState({ enabled: false, status: "unlocked" });
  useToast.getState().hide();
  Platform.OS = "android";
  saveAs = jest.fn(async () => "saved");
  (loadBackupSave as unknown as jest.Mock).mockReturnValue({ saveAs });
});
afterEach(() => {
  Platform.OS = originalOS;
  jest.restoreAllMocks();
  jest.clearAllMocks();
});

const lastBackupRows = () => sqlite.prepare("select * from app_setting where key = 'last_backup_at'").all();
const type = (id: string, v: string) => fireEvent.changeText(screen.getByTestId(id), v);

async function createAndWaitSheet() {
  await renderRouter("./app", { initialUrl: "/backup" });
  await screen.findByTestId("screen-backup", {}, { timeout: 5000 });
  await type("backup-password", PW);
  await type("backup-password-confirm", PW);
  await fireEvent.press(screen.getByTestId("backup-create"));
  await screen.findByText("File sao lưu đã sẵn sàng", {}, { timeout: 5000 });
}

describe("Android: save the backup file on the phone (#845)", () => {
  it("shows the ready sheet with the file name and no old toast", async () => {
    await createAndWaitSheet();
    expect(screen.getByTestId("backup-ready-name").props.children).toMatch(/^moneymates-\d{8}-\d{4}\.mmbk$/);
    expect(screen.queryByText("Đã tạo file sao lưu")).toBeNull();
    expect(Sharing.shareAsync).not.toHaveBeenCalled();
    expect(lastBackupRows()).toHaveLength(0);
  });

  it("saves, then shares the same file without building it again; records the date", async () => {
    const build = jest.spyOn(require("@/lib/backup"), "buildBackup");
    await createAndWaitSheet();
    await fireEvent.press(screen.getByTestId("backup-ready-save"));
    expect((await screen.findByTestId("backup-ready-saved")).props.children).toBe("Đã lưu file sao lưu");
    expect(useToast.getState().text).toBeNull();
    const [src, name] = saveAs.mock.calls[0];
    expect(name).toMatch(/\.mmbk$/);
    expect(src).toContain(name);
    expect(screen.getByTestId("backup-ready")).toBeTruthy();
    await waitFor(() => expect(lastBackupRows()).toHaveLength(1));
    await fireEvent.press(screen.getByTestId("backup-ready-share"));
    await waitFor(() => expect(Sharing.shareAsync).toHaveBeenCalledTimes(1));
    expect((Sharing.shareAsync as jest.Mock).mock.calls[0][0]).toBe(src);
    expect(build).toHaveBeenCalledTimes(1);
  });

  it("cancel: no error, sheet stays, last backup not recorded", async () => {
    saveAs.mockResolvedValueOnce("cancelled");
    await createAndWaitSheet();
    await fireEvent.press(screen.getByTestId("backup-ready-save"));
    await waitFor(() => expect(saveAs).toHaveBeenCalled());
    expect(screen.queryByTestId("backup-ready-error")).toBeNull();
    expect(screen.queryByTestId("backup-ready-saved")).toBeNull();
    expect(screen.getByTestId("backup-ready-save")).toBeTruthy();
    expect(lastBackupRows()).toHaveLength(0);
  });

  it("write failure: says so, sheet stays, last backup not recorded", async () => {
    saveAs.mockRejectedValueOnce(Object.assign(new Error("x"), { code: "write_failed" }));
    await createAndWaitSheet();
    await fireEvent.press(screen.getByTestId("backup-ready-save"));
    expect((await screen.findByTestId("backup-ready-error")).props.children).toBe("Không lưu được file. Hãy thử lại.");
    expect(lastBackupRows()).toHaveLength(0);
  });

  it("no save page: says so and Chia sẻ still works", async () => {
    saveAs.mockRejectedValueOnce(Object.assign(new Error("x"), { code: "unavailable" }));
    await createAndWaitSheet();
    await fireEvent.press(screen.getByTestId("backup-ready-save"));
    expect((await screen.findByTestId("backup-ready-error")).props.children).toBe(
      "Máy này không có trang lưu file. Hãy dùng Chia sẻ.",
    );
    await fireEvent.press(screen.getByTestId("backup-ready-share"));
    await waitFor(() => expect(Sharing.shareAsync).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(lastBackupRows()).toHaveLength(1));
  });

  it("missing native module gives the same message", async () => {
    (loadBackupSave as unknown as jest.Mock).mockReturnValue(null);
    await createAndWaitSheet();
    await fireEvent.press(screen.getByTestId("backup-ready-save"));
    expect((await screen.findByTestId("backup-ready-error")).props.children).toBe(
      "Máy này không có trang lưu file. Hãy dùng Chia sẻ.",
    );
  });

  it("close: deletes the cache file and records nothing", async () => {
    const del = jest.spyOn(require("expo-file-system").File.prototype, "delete");
    await createAndWaitSheet();
    await fireEvent.press(screen.getByTestId("backup-ready-close"));
    expect(del).toHaveBeenCalledTimes(1);
    expect(lastBackupRows()).toHaveLength(0);
  });

  it("never stores the password", async () => {
    const write = jest.spyOn(require("expo-file-system").File.prototype, "write");
    await createAndWaitSheet();
    await fireEvent.press(screen.getByTestId("backup-ready-save"));
    await screen.findByTestId("backup-ready-saved");
    const rows = sqlite.prepare("select key, value from app_setting").all();
    expect(JSON.stringify(rows)).not.toContain(PW);
    expect(Buffer.from(write.mock.calls[0][0] as Uint8Array).toString("latin1")).not.toContain(PW);
  });

  it("dark theme: stacked buttons use tokens only", async () => {
    useThemeStore.setState({ preference: "dark", hydrated: true });
    await createAndWaitSheet();
    const card = StyleSheet.flatten(screen.getByLabelText("File sao lưu đã sẵn sàng").props.style);
    expect(card.backgroundColor).toBe(darkColors.surface);
    expect(StyleSheet.flatten(screen.getByTestId("backup-ready-share").props.style)).toMatchObject({
      width: "100%",
    });
    expect(JSON.stringify(StyleSheet.flatten(screen.getByTestId("backup-ready-share").props.style))).toContain(
      darkColors.primary,
    );
  });
});

describe("iOS keeps the direct share sheet", () => {
  it("shares right away and shows no sheet", async () => {
    Platform.OS = "ios";
    await renderRouter("./app", { initialUrl: "/backup" });
    await screen.findByTestId("screen-backup", {}, { timeout: 5000 });
    await type("backup-password", PW);
    await type("backup-password-confirm", PW);
    await fireEvent.press(screen.getByTestId("backup-create"));
    await waitFor(() => expect(Sharing.shareAsync).toHaveBeenCalledTimes(1));
    expect(screen.queryByTestId("backup-ready")).toBeNull();
  });
});

describe("clearBackupCache", () => {
  it("deletes the backup directory and ignores errors", () => {
    const del = jest.spyOn(require("expo-file-system").Directory.prototype, "delete");
    fileIo.clearBackupCache();
    expect(del).toHaveBeenCalledTimes(1);
    del.mockImplementationOnce(() => {
      throw new Error("missing");
    });
    expect(() => fileIo.clearBackupCache()).not.toThrow();
  });
});
