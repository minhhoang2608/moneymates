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
import { darkColors, lightColors } from "@/theme/tokens";
import { Keyboard, ScrollView, StyleSheet, TextInput } from "react-native";
import { kdfOverride } from "@/lib/backup/useBackupActions";

jest.mock("@expo-google-fonts/inter", () => ({ useFonts: () => [true, null] }));
jest.mock("@/db/DatabaseProvider", () => ({
  DatabaseProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@/db/client", () => {
  const db = new Proxy({}, { get: (_t, key) => (global.__SET_TEST_DB__ as never)[key] });
  return { db };
});
let mockRestoreOverride: (() => Promise<void>) | null = null;
jest.mock("@/db/repositories", () => {
  const actual = jest.requireActual("@/db/repositories");
  return {
    ...actual,
    createBackupRepository: (...args: unknown[]) => {
      const repo = actual.createBackupRepository(...args);
      return mockRestoreOverride ? { ...repo, restoreSnapshot: () => mockRestoreOverride!() } : repo;
    },
  };
});
jest.mock("expo-constants", () => ({ __esModule: true, default: { expoConfig: { version: "9.9.9" } } }));

declare global {
  var __SET_TEST_DB__: object;
}

const PW = "matkhau123";
let file: string;
let sqlite: ReturnType<typeof openTestDb>["sqlite"];
const fresh = () => openTestDb(file).db as unknown as AnyDb;
const count = (table: string) =>
  (sqlite.prepare(`select count(*) c from ${table} where deleted_at is null`).get() as any).c;

async function seedData(db: AnyDb, expenses = 10) {
  const groups = createGroupRepository(db);
  const exp = createGroupExpenseRepository(db);
  const g1 = await groups.createGroup({ name: "Đà Lạt", members: ["An", "Bình"] });
  await groups.createGroup({ name: "Nhà trọ", members: ["Chi"] });
  const me = g1.members.find((m) => m.is_me)!;
  for (let i = 0; i < expenses; i++) {
    await exp.createGroupExpense({
      groupId: g1.id,
      amount: 90000 + i * 3000,
      payerMemberId: me.id,
      splitMode: "equal",
      shares: g1.members.map((m) => ({ memberId: m.id })),
      occurredAt: "2026-03-10T05:00:00Z",
      note: `Bữa ${i}`,
    });
  }
  return g1;
}

async function makeFile(password = PW, mutate?: (b: Uint8Array) => Uint8Array) {
  const snap = await createBackupRepository(fresh()).exportSnapshot();
  const bytes = await buildBackup(snap, password, new Date("2026-12-15T08:00:00.000Z"), { iterations: 1000 });
  return mutate ? mutate(bytes) : bytes;
}

beforeEach(() => {
  mockRestoreOverride = null;
  file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "mm-bk-")), "test.db");
  const t = openTestDb(file);
  sqlite = t.sqlite;
  global.__SET_TEST_DB__ = t.db;
  kdfOverride.iterations = 1000;
  queryClient.clear();
  useThemeStore.setState({ preference: "auto", hydrated: false });
  useAppLock.setState({ enabled: false, status: "unlocked" });
});
afterEach(() => {
  jest.restoreAllMocks();
  jest.clearAllMocks();
});

async function open(url = "/backup") {
  await renderRouter("./app", { initialUrl: url });
  await screen.findByTestId(url === "/backup" ? "screen-backup" : "screen-settings", {}, { timeout: 5000 });
}
const type = (id: string, v: string) => fireEvent.changeText(screen.getByTestId(id), v);
const disabled = (id: string) => screen.getByTestId(id).props.accessibilityState?.disabled;

async function pickAndUnlock(bytes: Uint8Array, pw = PW) {
  jest.spyOn(fileIo, "pickBackupFile").mockResolvedValue(bytes);
  await fireEvent.press(screen.getByTestId("restore-pick"));
  await type("restore-password", pw);
  await fireEvent.press(await screen.findByTestId("restore-unlock"));
}

describe("Sao lưu và khôi phục", () => {
  it("AC1: short or mismatched passwords disable creating and say why; warning and photo note are visible", async () => {
    await open();
    expect(screen.getByText("Quên mật khẩu thì không mở lại được file, kể cả MoneyMates.")).toBeTruthy();
    expect(screen.getByText("Ảnh hoá đơn, ảnh biên lai và ảnh đại diện không nằm trong file.")).toBeTruthy();
    expect(disabled("backup-create")).toBe(true);
    await type("backup-password", "abc");
    await type("backup-password-confirm", "abc");
    expect(screen.getByText("Mật khẩu cần ít nhất 8 ký tự.")).toBeTruthy();
    expect(disabled("backup-create")).toBe(true);
    await type("backup-password", PW);
    await type("backup-password-confirm", "matkhau124");
    expect(screen.getByText("Hai mật khẩu chưa khớp.")).toBeTruthy();
    expect(disabled("backup-create")).toBe(true);
    await type("backup-password-confirm", PW);
    expect(disabled("backup-create")).toBe(false);
  });

  it("AC2: creating shares a .mmbk file, deletes it, records the date and never persists the password", async () => {
    await seedData(fresh(), 2);
    const setSpy = jest.spyOn(createAppSettingRepository(fresh()), "set");
    await open();
    await type("backup-password", PW);
    await type("backup-password-confirm", PW);
    await fireEvent.press(screen.getByTestId("backup-create"));
    await waitFor(() => expect(Sharing.shareAsync).toHaveBeenCalledTimes(1));
    const [uri, opts] = (Sharing.shareAsync as jest.Mock).mock.calls[0];
    expect(uri).toMatch(/\.mmbk$/);
    expect(opts.mimeType).toBe("application/octet-stream");
    await waitFor(() =>
      expect(screen.getByTestId("backup-last").props.children).toMatch(/Lần gần nhất: \d\d\/\d\d\/\d{4}/),
    );
    const rows = sqlite.prepare("select key, value from app_setting").all() as { key: string; value: string }[];
    expect(rows.some((r) => r.key === "last_backup_at")).toBe(true);
    expect(JSON.stringify(rows)).not.toContain(PW);
    expect(setSpy).not.toHaveBeenCalled();
  });

  it("AC2: the cache file is deleted even when sharing throws, and an error shows", async () => {
    (Sharing.shareAsync as jest.Mock).mockRejectedValueOnce(new Error("boom"));
    const del = jest.spyOn(require("expo-file-system").File.prototype, "delete");
    await open();
    await type("backup-password", PW);
    await type("backup-password-confirm", PW);
    await fireEvent.press(screen.getByTestId("backup-create"));
    expect(await screen.findByTestId("backup-error-create_failed")).toBeTruthy();
    expect(del).toHaveBeenCalled();
    expect(sqlite.prepare("select * from app_setting where key = 'last_backup_at'").all()).toHaveLength(0);
  });

  it("AC2: Cài đặt shows the last backup date and opens the page", async () => {
    await createBackupRepository(fresh()).recordBackup("2026-12-15T08:00:00.000Z");
    await open("/settings");
    await waitFor(() => expect(screen.getByTestId("settings-backup-value").props.children).toMatch(/^\d\d\/\d\d ›$/));
    await fireEvent.press(screen.getByTestId("settings-backup-row"));
    expect(await screen.findByTestId("screen-backup")).toBeTruthy();
  });

  it("AC3: shows date and counts, Huỷ changes nothing, Khôi phục brings the data back", async () => {
    await seedData(fresh());
    const bytes = await makeFile();
    sqlite.exec("delete from expense_shares; delete from transactions");
    expect(count("transactions")).toBe(0);
    await open();
    await pickAndUnlock(bytes);
    expect(await screen.findByText("Khôi phục từ file này?")).toBeTruthy();
    expect(screen.getByText(/^Bản ngày \d\d\/12\/2026$/)).toBeTruthy();
    expect(screen.getByText("2 nhóm · 10 khoản chi")).toBeTruthy();
    expect(screen.getByText("Toàn bộ dữ liệu đang có trên máy sẽ được thay bằng bản này.")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("restore-confirm-cancel"));
    expect(count("transactions")).toBe(0);
    await pickAndUnlock(bytes);
    const reset = jest.spyOn(queryClient, "resetQueries");
    await fireEvent.press(await screen.findByTestId("restore-confirm-confirm"));
    await waitFor(() => expect(count("transactions")).toBe(10));
    expect(count("groups")).toBe(2);
    await waitFor(() => expect(reset).toHaveBeenCalled());
  });

  it.each([
    ["wrong password", async () => ({ bytes: await makeFile(), pw: "saimatkhau1" }), "Sai mật khẩu.", false],
    [
      "damaged file",
      async () => ({ bytes: new Uint8Array([1, 2, 3, 4, 5]), pw: PW }),
      "File bị hỏng hoặc không phải file sao lưu MoneyMates.",
      true,
    ],
    [
      "newer version",
      async () => {
        const snap = await createBackupRepository(fresh()).exportSnapshot();
        const real = await buildBackup(snap, PW, new Date(), { iterations: 1000 });
        const td = new TextDecoder();
        const te = new TextEncoder();
        return { bytes: await newer(real, td, te), pw: PW };
      },
      "File được tạo từ bản MoneyMates mới hơn. Hãy cập nhật app.",
      true,
    ],
  ])("AC4: %s shows its own message and changes nothing", async (_n, make, message) => {
    await seedData(fresh(), 3);
    const before = [count("transactions"), count("groups")];
    const { bytes, pw } = await (make as () => Promise<{ bytes: Uint8Array; pw: string }>)();
    const restoreSpy = jest.spyOn(createBackupRepository(fresh()), "restoreSnapshot");
    await open();
    await pickAndUnlock(bytes, pw);
    expect(await screen.findByText(message as string)).toBeTruthy();
    expect(screen.queryByText("Khôi phục từ file này?")).toBeNull();
    expect([count("transactions"), count("groups")]).toEqual(before);
    expect(restoreSpy).not.toHaveBeenCalled();
  });

  it("AC5: a restore that fails shows an error and leaves the data", async () => {
    await seedData(fresh(), 3);
    const bytes = await makeFile();
    // A trigger makes the insert of restored rows fail inside the transaction.
    sqlite.exec("create trigger fail_ins before insert on transactions begin select raise(abort, 'boom'); end;");
    await open();
    const reset = jest.spyOn(queryClient, "resetQueries");
    await pickAndUnlock(bytes);
    await fireEvent.press(await screen.findByTestId("restore-confirm-confirm"));
    expect(await screen.findByTestId("backup-error-restore_failed")).toBeTruthy();
    expect(screen.getByText("Khôi phục không thành công. Dữ liệu trên máy vẫn như cũ.")).toBeTruthy();
    expect(count("transactions")).toBe(3);
    expect(count("groups")).toBe(2);
    expect(reset).not.toHaveBeenCalled();
  });

  it("AC5: a restore reloads the settings-backed stores (theme, app lock)", async () => {
    const settings = createAppSettingRepository(fresh());
    await settings.set("theme_preference", "dark");
    await settings.set("app_lock_enabled", true);
    const bytes = await makeFile();
    await settings.set("theme_preference", "light");
    await settings.set("app_lock_enabled", false);
    useThemeStore.setState({ preference: "light", hydrated: true });
    useAppLock.setState({ enabled: false, status: "unlocked" });
    await open();
    await pickAndUnlock(bytes);
    await fireEvent.press(await screen.findByTestId("restore-confirm-confirm"));
    await waitFor(() => expect(useThemeStore.getState().preference).toBe("dark"));
    expect(useAppLock.getState().enabled).toBe(true);
    // The current session stays unlocked.
    expect(useAppLock.getState().status).toBe("unlocked");
  });
});

describe("pick errors", () => {
  const err = (k: string) => `backup-error-${k}`;
  it("picker failure shows its own message, not 'damaged'", async () => {
    jest.spyOn(fileIo, "pickBackupFile").mockRejectedValue(new fileIo.BackupPickError("picker_unavailable"));
    await open();
    await fireEvent.press(screen.getByTestId("restore-pick"));
    expect(await screen.findByTestId(err("picker_unavailable"))).toBeTruthy();
    expect(screen.getByText("Không mở được trình chọn file trên máy này.")).toBeTruthy();
    expect(screen.queryByText(/File bị hỏng/)).toBeNull();
    expect(screen.queryByTestId("restore-password")).toBeNull();
  });
  it("read failure and unknown errors show read_failed, never damaged", async () => {
    const spy = jest.spyOn(fileIo, "pickBackupFile").mockRejectedValue(new Error("boom"));
    await open();
    await fireEvent.press(screen.getByTestId("restore-pick"));
    expect(await screen.findByTestId(err("read_failed"))).toBeTruthy();
    expect(screen.queryByText(/File bị hỏng/)).toBeNull();
    spy.mockRejectedValue(new fileIo.BackupPickError("read_failed"));
    await fireEvent.press(screen.getByTestId("restore-pick"));
    expect(await screen.findByText("Không đọc được file. Hãy tải file về máy rồi thử lại.")).toBeTruthy();
  });
  it("cancel clears an earlier error and shows none", async () => {
    const spy = jest.spyOn(fileIo, "pickBackupFile").mockRejectedValue(new Error("x"));
    await open();
    await fireEvent.press(screen.getByTestId("restore-pick"));
    await screen.findByTestId(err("read_failed"));
    spy.mockResolvedValue(null);
    await fireEvent.press(screen.getByTestId("restore-pick"));
    await waitFor(() => expect(screen.queryByTestId(err("read_failed"))).toBeNull());
    expect(screen.getByTestId("restore-pick")).toBeTruthy();
  });
});

describe("busy state", () => {
  const never = () => new Promise<never>(() => {});

  it("shows the spinner and 'Đang xử lý…' before the key derivation starts, and ignores a second tap", async () => {
    const crypto = require("@/lib/backup/crypto");
    const spy = jest.spyOn(crypto, "deriveKeys").mockImplementation(never);
    await open();
    await type("backup-password", PW);
    await type("backup-password-confirm", PW);
    await fireEvent.press(screen.getByTestId("backup-create"));
    await fireEvent.press(screen.getByTestId("backup-create"));
    expect(await screen.findByTestId("backup-busy")).toBeTruthy();
    expect(screen.getByText("Đang xử lý…")).toBeTruthy();
    expect(spy).not.toHaveBeenCalled();
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(1));
  });

  it("shows the spinner on Mở file and ignores a double tap", async () => {
    await seedData(fresh(), 2);
    const bytes = await makeFile();
    const crypto = require("@/lib/backup/crypto");
    const spy = jest.spyOn(crypto, "deriveKeys").mockImplementation(never);
    await open();
    jest.spyOn(fileIo, "pickBackupFile").mockResolvedValue(bytes);
    await fireEvent.press(screen.getByTestId("restore-pick"));
    await type("restore-password", PW);
    const unlock = await screen.findByTestId("restore-unlock");
    await fireEvent.press(unlock);
    await fireEvent.press(unlock);
    expect(await screen.findByTestId("restore-busy")).toBeTruthy();
    expect(screen.getByText("Đang xử lý…")).toBeTruthy();
    expect(spy).not.toHaveBeenCalled();
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(1));
  });

  it("shows the spinner on Khôi phục, calls restore once, and clears busy afterwards", async () => {
    await seedData(fresh(), 2);
    const bytes = await makeFile();
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const restoreMock = jest.fn(() => gate);
    mockRestoreOverride = restoreMock;
    await open();
    await pickAndUnlock(bytes);
    const confirmBtn = await screen.findByTestId("restore-confirm-confirm");
    await fireEvent.press(confirmBtn);
    await fireEvent.press(confirmBtn);
    expect(await screen.findByTestId("restore-confirm-busy")).toBeTruthy();
    await waitFor(() => expect(restoreMock).toHaveBeenCalledTimes(1));
    release();
    await waitFor(() => expect(screen.queryByTestId("restore-confirm-busy")).toBeNull());
    expect(restoreMock).toHaveBeenCalledTimes(1);
  });

  it("clears busy after a failure so the button works again", async () => {
    (Sharing.shareAsync as jest.Mock).mockRejectedValueOnce(new Error("boom"));
    await open();
    await type("backup-password", PW);
    await type("backup-password-confirm", PW);
    await fireEvent.press(screen.getByTestId("backup-create"));
    expect(await screen.findByTestId("backup-error-create_failed")).toBeTruthy();
    expect(screen.queryByTestId("backup-busy")).toBeNull();
    expect(disabled("backup-create")).toBe(false);
  });
});

describe("dark theme", () => {
  const flat = (id: string) => StyleSheet.flatten(screen.getByTestId(id).props.style);
  beforeEach(() => {
    useThemeStore.setState({ preference: "dark", hydrated: true });
  });
  it("AC6: the page uses dark tokens", async () => {
    await open();
    expect(flat("screen-backup").backgroundColor).toBe(darkColors.background);
    expect(flat("screen-backup").backgroundColor).not.toBe(lightColors.background);
    expect(flat("backup-warning").color).toBe(darkColors.warningText);
    expect(flat("backup-photo-note").color).toBe(darkColors.textMuted);
    expect(flat("backup-last").color).toBe(darkColors.textMuted);
    await type("backup-password", PW);
    await type("backup-password-confirm", PW);
    const create = StyleSheet.flatten(screen.getByTestId("backup-create").props.style);
    expect(create.backgroundColor).not.toBe(lightColors.surface);
    expect(screen.getByText("Tạo file sao lưu")).toBeTruthy();
  });

  it("AC6: the restore confirmation uses dark tokens", async () => {
    await seedData(fresh(), 2);
    const bytes = await makeFile();
    await open();
    await pickAndUnlock(bytes);
    await screen.findByText("Khôi phục từ file này?");
    const card = StyleSheet.flatten(screen.getByLabelText("Khôi phục từ file này?").props.style);
    expect(card.backgroundColor).toBe(darkColors.surface);
    expect(card.backgroundColor).not.toBe(lightColors.surface);
    expect(StyleSheet.flatten(screen.getByText("Khôi phục từ file này?").props.style).color).toBe(darkColors.text);
    expect(flat("restore-confirm-counts").color).toBe(darkColors.textMuted);
    const cancel = StyleSheet.flatten(screen.getByTestId("restore-confirm-cancel").props.style);
    expect(JSON.stringify(cancel)).toContain(darkColors.primary);
  });
});

describe("fileIo", () => {
  it("returns null when the picker is cancelled", async () => {
    expect(await fileIo.pickBackupFile()).toBeNull();
    expect(DocumentPicker.getDocumentAsync).toHaveBeenCalledWith(
      expect.objectContaining({ copyToCacheDirectory: false }),
    );
  });
  it("throws picker_unavailable when the picker cannot open", async () => {
    (DocumentPicker.getDocumentAsync as jest.Mock).mockRejectedValueOnce(new Error("no activity"));
    await expect(fileIo.pickBackupFile()).rejects.toMatchObject({ kind: "picker_unavailable" });
  });
  it("throws read_failed when the chosen file cannot be read, and never deletes it", async () => {
    (DocumentPicker.getDocumentAsync as jest.Mock).mockResolvedValueOnce({
      canceled: false,
      assets: [{ uri: "file:///nope/x.mmbk" }],
    });
    const del = jest.spyOn(File.prototype, "delete");
    jest.spyOn(File.prototype, "bytes").mockRejectedValueOnce(new Error("offline"));
    await expect(fileIo.pickBackupFile()).rejects.toMatchObject({ kind: "read_failed" });
    expect(del).not.toHaveBeenCalled();
  });
  it("opens the picker again after an abandoned pick, and ignores the late result of the old one", async () => {
    const gd = DocumentPicker.getDocumentAsync as jest.Mock;
    let resolveFirst: (v: unknown) => void = () => {};
    gd.mockReturnValueOnce(new Promise((r) => (resolveFirst = r)));
    gd.mockResolvedValueOnce({ canceled: false, assets: [{ uri: "file:///new/b.mmbk" }] });
    const bytes = jest.spyOn(File.prototype, "bytes").mockResolvedValue(new Uint8Array([7]));
    const first = fileIo.pickBackupFile();
    const second = fileIo.pickBackupFile();
    expect(await second).toEqual(new Uint8Array([7]));
    resolveFirst({ canceled: false, assets: [{ uri: "file:///old/a.mmbk" }] });
    expect(await first).toBeNull();
    expect(gd).toHaveBeenCalledTimes(2);
    expect(bytes).toHaveBeenCalledTimes(1);
  });
  it("treats an abandoned pick settled as cancelled as null, without an error", async () => {
    (DocumentPicker.getDocumentAsync as jest.Mock).mockResolvedValueOnce({ canceled: true, assets: null });
    expect(await fileIo.pickBackupFile()).toBeNull();
  });
  it("names the file moneymates-YYYYMMDD-HHmm.mmbk", () => {
    expect(fileIo.backupFileName(new Date(2026, 11, 5, 9, 7))).toBe("moneymates-20261205-0907.mmbk");
  });
});

// Rewrites formatVersion in the (hash-protected) header so the file looks like it came from a newer app.
async function newer(real: Uint8Array, td: TextDecoder, te: TextEncoder): Promise<Uint8Array> {
  const prefix = 8;
  const len = new DataView(real.buffer, real.byteOffset).getUint32(4, false);
  const header = JSON.parse(td.decode(real.subarray(prefix, prefix + len)));
  header.formatVersion = FORMAT_VERSION + 1;
  const hb = te.encode(JSON.stringify(header));
  const rest = real.subarray(prefix + len + 32);
  const out = new Uint8Array(prefix + hb.length + 32 + rest.length);
  out.set(real.subarray(0, 4), 0);
  new DataView(out.buffer).setUint32(4, hb.length, false);
  out.set(hb, prefix);
  out.set(sha256(hb), prefix + hb.length);
  out.set(rest, prefix + hb.length + 32);
  return out;
}

describe("keyboard keys (#846)", () => {
  const submit = (id: string) => fireEvent(screen.getByTestId(id), "submitEditing");

  const layout = (id: string, y: number) =>
    fireEvent(screen.getByTestId(id), "layout", { nativeEvent: { layout: { x: 0, y, width: 300, height: 50 } } });

  const stubScroll = () =>
    jest.spyOn(ScrollView.prototype as unknown as Record<string, () => void>, "scrollTo").mockImplementation(() => {});

  it("sets the key type and keeps the keyboard open on submit", async () => {
    await open();
    expect(screen.getByTestId("backup-password").props.returnKeyType).toBe("next");
    expect(screen.getByTestId("backup-password").props.submitBehavior).toBe("submit");
    expect(screen.getByTestId("backup-password-confirm").props.returnKeyType).toBe("done");
    expect(screen.getByTestId("backup-password-confirm").props.submitBehavior).toBe("submit");
    jest.spyOn(fileIo, "pickBackupFile").mockResolvedValue(await makeFile());
    await fireEvent.press(screen.getByTestId("restore-pick"));
    const pw = await screen.findByTestId("restore-password");
    expect(pw.props.returnKeyType).toBe("done");
    expect(pw.props.submitBehavior).toBe("submit");
  });

  it("next moves to the confirm field and starts nothing", async () => {
    const focus = jest.spyOn(TextInput.prototype, "focus");
    await open();
    await type("backup-password", PW);
    await submit("backup-password");
    expect(focus).toHaveBeenCalled();
    expect(screen.queryByTestId("backup-busy")).toBeNull();
    expect(Sharing.shareAsync).not.toHaveBeenCalled();
  });

  it("done with valid input closes the keyboard, scrolls to the button and creates the backup", async () => {
    const dismiss = jest.spyOn(Keyboard, "dismiss");
    const scrollTo = stubScroll();
    await open();
    await type("backup-password", PW);
    await type("backup-password-confirm", PW);
    await layout("backup-card", 100);
    await layout("backup-create", 400);
    await submit("backup-password-confirm");
    expect(dismiss).toHaveBeenCalled();
    await waitFor(() => expect(scrollTo).toHaveBeenCalledWith({ y: 100 + 400 - 120, animated: true }));
    await waitFor(() => expect(Sharing.shareAsync).toHaveBeenCalledTimes(1));
  });

  it.each([
    ["too short", "abc", "abc", "Mật khẩu cần ít nhất 8 ký tự."],
    ["mismatch", PW, "matkhau124", "Hai mật khẩu chưa khớp."],
  ])("done with invalid input (%s) shows the reason and starts nothing", async (_n, a, b, text) => {
    const dismiss = jest.spyOn(Keyboard, "dismiss");
    await open();
    await type("backup-password", a);
    await type("backup-password-confirm", b);
    await submit("backup-password-confirm");
    expect(screen.getByTestId("backup-password-reason").props.children).toBe(text);
    expect(dismiss).not.toHaveBeenCalled();
    expect(screen.queryByTestId("backup-busy")).toBeNull();
    expect(Sharing.shareAsync).not.toHaveBeenCalled();
  });

  it("key twice, or key then button, creates once", async () => {
    await seedData(fresh(), 2);
    const spy = jest.spyOn(require("@/lib/backup"), "buildBackup");
    await open();
    await type("backup-password", PW);
    await type("backup-password-confirm", PW);
    await submit("backup-password-confirm");
    await submit("backup-password-confirm");
    await fireEvent.press(screen.getByTestId("backup-create"));
    await waitFor(() => expect(Sharing.shareAsync).toHaveBeenCalledTimes(1));
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("restore: the key opens the file once and the confirmation still appears; the key never restores", async () => {
    await seedData(fresh());
    const bytes = await makeFile();
    sqlite.exec("delete from expense_shares; delete from transactions");
    const focus = jest.spyOn(TextInput.prototype, "focus");
    const scrollTo = stubScroll();
    await open();
    jest.spyOn(fileIo, "pickBackupFile").mockResolvedValue(bytes);
    await fireEvent.press(screen.getByTestId("restore-pick"));
    await screen.findByTestId("restore-password");
    expect(focus).toHaveBeenCalled();
    await type("restore-password", PW);
    await layout("restore-card", 700);
    await layout("restore-field", 90);
    await layout("restore-unlock", 80);
    await submit("restore-password");
    await waitFor(() => expect(scrollTo).toHaveBeenCalledWith({ y: 700 + 90 + 80 - 120, animated: true }));
    await submit("restore-password");
    expect(await screen.findByText("Khôi phục từ file này?")).toBeTruthy();
    await submit("restore-password");
    expect(count("transactions")).toBe(0);
    await fireEvent.press(screen.getByTestId("restore-confirm-confirm"));
    await waitFor(() => expect(count("transactions")).toBe(10));
  });
});

describe("restore errors are visible and the keyboard returns (#895)", () => {
  const layout = (id: string, y: number) =>
    fireEvent(screen.getByTestId(id), "layout", { nativeEvent: { layout: { x: 0, y, width: 300, height: 50 } } });
  const stubScroll = () =>
    jest.spyOn(ScrollView.prototype as unknown as Record<string, () => void>, "scrollTo").mockImplementation(() => {});
  const { within } = require("expo-router/testing-library");

  it("focuses the password field after a pick; a cancelled picker opens no keyboard", async () => {
    const focus = jest.spyOn(TextInput.prototype, "focus");
    const spy = jest.spyOn(fileIo, "pickBackupFile").mockResolvedValue(null);
    await open();
    await fireEvent.press(screen.getByTestId("restore-pick"));
    await waitFor(() => expect(spy).toHaveBeenCalled());
    expect(focus).not.toHaveBeenCalled();
    expect(screen.queryByTestId("restore-field")).toBeNull();
    spy.mockResolvedValue(await makeFile());
    await fireEvent.press(screen.getByTestId("restore-pick"));
    await screen.findByTestId("restore-password");
    expect(focus).toHaveBeenCalled();
  });

  it.each([
    ["the Hoàn tất key", async () => fireEvent(screen.getByTestId("restore-password"), "submitEditing")],
    ["the Mở file button", async () => fireEvent.press(screen.getByTestId("restore-unlock"))],
  ])("a wrong password shows inside the restore field via %s, keeps the text and refocuses", async (_n, act) => {
    const scrollTo = stubScroll();
    await open();
    jest.spyOn(fileIo, "pickBackupFile").mockResolvedValue(await makeFile());
    await fireEvent.press(screen.getByTestId("restore-pick"));
    await screen.findByTestId("restore-password");
    await layout("restore-card", 700);
    await layout("restore-field", 90);
    await type("restore-password", "saimatkhau1");
    const focus = jest.spyOn(TextInput.prototype, "focus");
    await act();
    const err = await screen.findByTestId("backup-error-wrong_password");
    expect(within(screen.getByTestId("restore-field")).getByTestId("backup-error-wrong_password")).toBe(err);
    await waitFor(() => expect(scrollTo).toHaveBeenCalledWith({ y: 700 + 90 - 12, animated: true }));
    expect(focus).toHaveBeenCalled();
    expect(screen.getByTestId("restore-password").props.value).toBe("saimatkhau1");
    await type("restore-password", PW);
    await fireEvent.press(screen.getByTestId("restore-unlock"));
    expect(await screen.findByText("Khôi phục từ file này?")).toBeTruthy();
  });

  it.each([
    ["damaged", async () => ({ bytes: new Uint8Array([1, 2, 3, 4, 5]), pw: PW })],
    ["picker_unavailable", null],
    ["read_failed", null],
  ])("%s shows inside the restore card and scrolls to it", async (kind, make) => {
    const dismiss = jest.spyOn(Keyboard, "dismiss");
    const scrollTo = stubScroll();
    await open();
    await layout("restore-card", 700);
    if (make) {
      const { bytes, pw } = await make();
      await pickAndUnlock(bytes, pw);
    } else {
      jest.spyOn(fileIo, "pickBackupFile").mockRejectedValue(new fileIo.BackupPickError(kind as never));
      await fireEvent.press(screen.getByTestId("restore-pick"));
    }
    const err = await screen.findByTestId(`backup-error-${kind}`);
    expect(within(screen.getByTestId("restore-card")).getByTestId(`backup-error-${kind}`)).toBe(err);
    expect(dismiss).toHaveBeenCalled();
    await waitFor(() => expect(scrollTo).toHaveBeenCalledWith({ y: 700 - 12, animated: true }));
  });
});
