import { fireEvent, renderRouter, screen, waitFor, within } from "expo-router/testing-library";
import * as Sharing from "expo-sharing";
import fs from "node:fs";
import path from "node:path";
import { Alert, StyleSheet } from "react-native";
import { captureRef } from "react-native-view-shot";

import {
  createBankAccountRepository,
  createGroupExpenseRepository,
  createGroupRepository,
  createProfileRepository,
  createSettlementRepository,
} from "@/db/repositories";
import type { AnyDb } from "@/db/seed";
import { openTestDb } from "@/db/testing/testDb";
import { parseVietQr } from "@/lib/vietqr";
import { useThemeStore } from "@/stores/theme";
import { useToast } from "@/stores/toast";
import { darkColors, lightColors, QR_INK, QR_PAPER } from "@/theme/tokens";

jest.mock("@expo-google-fonts/inter", () => ({ useFonts: () => [true, null] }));
jest.mock("@/db/DatabaseProvider", () => ({
  DatabaseProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@/db/client", () => {
  const db = new Proxy({}, { get: (_t, key) => (global.__SHARE_TEST_DB__ as never)[key] });
  return { db };
});

declare global {
  var __SHARE_TEST_DB__: object;
}

const db = () => global.__SHARE_TEST_DB__ as AnyDb;
const capture = captureRef as jest.Mock;
const shareAsync = Sharing.shareAsync as jest.Mock;

beforeEach(() => {
  global.__SHARE_TEST_DB__ = openTestDb().db;
  useThemeStore.setState({ preference: "light", hydrated: true });
  useToast.getState().hide();
  capture.mockClear();
  shareAsync.mockClear();
});
afterEach(() => {
  delete process.env.EXPO_PUBLIC_E2E;
  jest.restoreAllMocks();
});

const addAccount = () =>
  createBankAccountRepository(db()).addAccount({
    bank_bin: "970407",
    account_no: "190345676789",
    account_name: "HOANG LE",
  });

/** "Đà Lạt": Tôi, An, Bình and Chi share 2.400.000đ equally; Bình already paid 50.000đ of it for the group. */
async function daLat({ account = true, name = "Hoàng" } = {}) {
  await createProfileRepository(db()).setDisplayName(name);
  if (account) await addAccount();
  const group = await createGroupRepository(db()).createGroup({ name: "Đà Lạt", members: ["An", "Bình", "Chi"] });
  const [me, an, binh, chi] = group.members.map((m) => m.id);
  const expenses = createGroupExpenseRepository(db());
  const add = (payerMemberId: string, amount: number, memberIds = [me, an, binh, chi]) =>
    expenses.createGroupExpense({
      groupId: group.id,
      amount,
      payerMemberId,
      splitMode: "equal",
      shares: memberIds.map((memberId) => ({ memberId })),
      occurredAt: "2026-12-20T08:00:00Z",
    });
  await add(me, 2_350_000);
  await add(binh, 50_000);
  const settlements = createSettlementRepository(db());
  await settlements.markPaid(group.id, an, 600_000);
  return { group, me, an, binh, chi, add, settlements };
}
async function open(id: string) {
  await renderRouter("./app", { initialUrl: `/group/share-summary?id=${id}` });
  await screen.findByTestId("summary-image");
}
const row = (id: string) => within(screen.getByTestId(`summary-image-row-${id}`));
const image = () => within(screen.getByTestId("summary-image"));

describe("Gửi tổng kết (#579)", () => {
  it("opens from Tổng kết", async () => {
    const { group } = await daLat();
    await renderRouter("./app", { initialUrl: `/group/summary?id=${group.id}` });
    await fireEvent.press(await screen.findByTestId("summary-send"));
    expect(await screen.findByTestId("screen-share-summary")).toBeTruthy();
    expect(await screen.findByTestId("summary-image")).toBeTruthy();
  });

  it("AC1: shows the group, total, people, shares, who still sends, who paid and the QR", async () => {
    const { group, me, an, binh, chi } = await daLat();
    await open(group.id);
    expect(image().getByText("Đà Lạt")).toBeTruthy();
    expect(screen.getByTestId("summary-image-total")).toHaveTextContent("2.400.000đ");
    expect(screen.getByTestId("summary-image-people")).toHaveTextContent("4 người · mỗi người 600.000đ");
    expect(image().getByText("Chuyển cho Hoàng")).toBeTruthy();
    expect(row(binh).getByText("550.000đ")).toBeTruthy();
    expect(row(chi).getByText("600.000đ")).toBeTruthy();
    expect(row(an).getByText("Đã trả 600.000đ")).toBeTruthy();
    expect(screen.queryByTestId(`summary-image-row-${me}`)).toBeNull();
    expect(image().getByText("HOANG LE")).toBeTruthy();
    expect(image().getByText("Techcombank")).toBeTruthy();
    expect(image().getByText("1903 4567 6789")).toBeTruthy();
    expect(image().getByText("Nội dung: Da Lat + tên")).toBeTruthy();
    const parsed = parseVietQr(image().getByTestId("qr-svg").props.value);
    expect(parsed).toMatchObject({ kind: "vietqr", account: "190345676789" });
    expect(parsed.kind === "vietqr" && parsed.amount).toBeFalsy();
  });

  it("lists every person's own share when the shares differ, Tôi by name", async () => {
    const { group, me, an, add } = await daLat();
    await add(me, 100_000, [me, an]);
    await open(group.id);
    expect(screen.getByTestId("summary-image-people")).toHaveTextContent("4 người");
    expect(row(me).getByText("Hoàng")).toBeTruthy();
    expect(row(me).getByText("Phải chịu 650.000đ")).toBeTruthy();
    expect(row(an).getByText("Phải chịu 650.000đ")).toBeTruthy();
    expect(row(an).getByText("50.000đ")).toBeTruthy();
  });

  it("says who gets money back and who owes nothing", async () => {
    const { group, binh, chi, add } = await daLat();
    await add(binh, 1_000_000, [chi]);
    await add(chi, 1_600_000, [chi]);
    await open(group.id);
    expect(row(binh).getByText("Nhận lại 450.000đ")).toBeTruthy();
    expect(row(chi).getByText("1.600.000đ")).toBeTruthy();
  });

  it("AC2: the switch removes QR, account number and holder, and restores them", async () => {
    const { group } = await daLat();
    await open(group.id);
    await fireEvent(screen.getByTestId("share-summary-with-qr"), "valueChange", false);
    expect(screen.queryByTestId("summary-image-qr")).toBeNull();
    expect(screen.queryByTestId("qr-svg")).toBeNull();
    expect(screen.queryByText("HOANG LE")).toBeNull();
    expect(screen.queryByText("1903 4567 6789")).toBeNull();
    await fireEvent.press(screen.getByTestId("share-summary-share"));
    await waitFor(() => expect(shareAsync).toHaveBeenCalledTimes(1));
    await fireEvent(screen.getByTestId("share-summary-with-qr"), "valueChange", true);
    expect(image().getByText("HOANG LE")).toBeTruthy();
    expect(image().getByText("1903 4567 6789")).toBeTruthy();
    expect(image().getByTestId("qr-svg")).toBeTruthy();
  });

  it("AC3: without any account there is no QR section and the suggestion opens Tài khoản nhận tiền", async () => {
    const { group } = await daLat({ account: false });
    await open(group.id);
    expect(screen.queryByTestId("summary-image-qr")).toBeNull();
    expect(screen.queryByTestId("share-summary-with-qr")).toBeNull();
    expect(screen.getByText("Nhóm chưa có tài khoản nhận tiền")).toBeTruthy();
    await fireEvent.press(screen.getByText("Thêm tài khoản"));
    expect(await screen.findByTestId("screen-bank-accounts")).toBeTruthy();
  });

  it("AC3: when accounts exist but the group has none, the suggestion opens the group form", async () => {
    const { group } = await daLat({ account: false });
    await addAccount();
    await open(group.id);
    await fireEvent.press(screen.getByText("Chọn tài khoản"));
    expect(await screen.findByTestId("screen-group-edit")).toBeTruthy();
  });

  it("AC4: Chia sẻ ảnh captures the preview and opens the share sheet with the file", async () => {
    const { group } = await daLat();
    await open(group.id);
    await fireEvent.press(screen.getByTestId("share-summary-share"));
    await waitFor(() =>
      expect(shareAsync).toHaveBeenCalledWith(
        "file:///cache/capture.png",
        expect.objectContaining({ mimeType: "image/png" }),
      ),
    );
    expect(capture).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ format: "png" }));
  });

  it("AC4: tells the user when the image can't be made or shared, and the button works again", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    const { group } = await daLat();
    await open(group.id);
    capture.mockRejectedValueOnce(new Error("no view"));
    await fireEvent.press(screen.getByTestId("share-summary-share"));
    await waitFor(() => expect(alert).toHaveBeenCalledWith("Không tạo được ảnh. Thử lại nhé."));
    (Sharing.isAvailableAsync as jest.Mock).mockResolvedValueOnce(false);
    await fireEvent.press(screen.getByTestId("share-summary-share"));
    await waitFor(() => expect(alert).toHaveBeenCalledWith("Máy này không hỗ trợ chia sẻ."));
    expect(shareAsync).not.toHaveBeenCalled();
  });

  it("AC5: a partial payment lowers what is still to send", async () => {
    const { group, binh, settlements } = await daLat();
    await settlements.markPaid(group.id, binh, 300_000);
    await open(group.id);
    expect(row(binh).getByText("250.000đ")).toBeTruthy();
  });

  it.each([
    ["light", lightColors],
    ["dark", darkColors],
  ] as const)("AC6: uses the %s tokens and keeps the QR black on white", async (preference, colors) => {
    useThemeStore.setState({ preference, hydrated: true });
    const { group } = await daLat();
    await open(group.id);
    const bg = (id: string) => StyleSheet.flatten(screen.getByTestId(id).props.style).backgroundColor;
    expect(bg("screen-share-summary")).toBe(colors.background);
    expect(bg("summary-image")).toBe(colors.background);
    expect(bg("summary-image-card")).toBe(colors.surface);
    expect(screen.getByTestId("qr-svg").props).toMatchObject({ color: QR_INK, backgroundColor: QR_PAPER });
  });

  it("AC6: E2E mode captures the image but shows a toast instead of the share sheet", async () => {
    process.env.EXPO_PUBLIC_E2E = "1";
    const { group } = await daLat();
    await open(group.id);
    await fireEvent.press(screen.getByTestId("share-summary-share"));
    await waitFor(() => expect(useToast.getState().text).toBe("Đã mở bảng chia sẻ (E2E)"));
    expect(capture).toHaveBeenCalled();
    expect(shareAsync).not.toHaveBeenCalled();
    const flow = fs.readFileSync(path.join(__dirname, "../../.maestro/share-summary.yaml"), "utf8");
    expect(flow).toContain(String.raw`Đã mở bảng chia sẻ \\(E2E\\)`);
  });

  it("falls back to Tôi without a profile name and handles a missing group", async () => {
    const { group } = await daLat({ name: "" });
    await open(group.id);
    expect(image().getByText("Chuyển cho Tôi")).toBeTruthy();
    await renderRouter("./app", { initialUrl: "/group/share-summary?id=missing" });
    expect(await screen.findByTestId("group-not-found")).toBeTruthy();
    expect(screen.queryByTestId("share-summary-share")).toBeNull();
  });
});
