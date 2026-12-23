import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import * as Sharing from "expo-sharing";
import { Alert, StyleSheet } from "react-native";
import { captureRef } from "react-native-view-shot";
import { act, fireEvent, renderRouter, screen, waitFor, within } from "expo-router/testing-library";

import {
  createBankAccountRepository,
  createGroupExpenseRepository,
  createGroupRepository,
  createProfileRepository,
} from "@/db/repositories";
import type { AnyDb } from "@/db/seed";
import { openTestDb } from "@/db/testing/testDb";
import { DEFAULT_CATEGORIES } from "@/lib/category/defaults";
import { useThemeStore } from "@/stores/theme";
import { chartColors, tokensFor } from "@/theme/tokens";

jest.mock("@expo-google-fonts/inter", () => ({ useFonts: () => [true, null] }));
jest.mock("@/db/DatabaseProvider", () => ({
  DatabaseProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@/db/client", () => {
  const db = new Proxy({}, { get: (_t, key) => (global.__RECAP_TEST_DB__ as never)[key] });
  return { db };
});
let mockGate: Promise<void> | null = null; // holds the group read back, to see the loading state
jest.mock("@/db/repositories", () => {
  const actual = jest.requireActual("@/db/repositories");
  return {
    ...actual,
    createGroupRepository: (db: unknown) => {
      const repo = actual.createGroupRepository(db);
      return { ...repo, getGroup: async (id: string) => (await mockGate, repo.getGroup(id)) };
    },
  };
});

declare global {
  var __RECAP_TEST_DB__: object;
}

const cat = (name: string) => DEFAULT_CATEGORIES.find((c) => c.name === name && c.type === "expense")!.id;
const ACCOUNT_NO = "0123456789";

let file: string;
const d = () => openTestDb(file).db as unknown as AnyDb;

beforeEach(() => {
  file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "mm-recap-")), "test.db");
  global.__RECAP_TEST_DB__ = openTestDb(file).db;
});
afterEach(() => useThemeStore.setState({ preference: "auto", hydrated: false }));

type Expense = { note: string; amount: number; category: string; at: string; payer?: number };

async function seedTrip(expenses: Expense[], dates = true) {
  await createProfileRepository(d()).setDisplayName("Hoàng");
  const account = await createBankAccountRepository(d()).addAccount({
    bank_bin: "970423",
    bank_name: "TPBank",
    account_no: ACCOUNT_NO,
    account_name: "LE HOANG",
  } as never);
  const g = await createGroupRepository(d()).createGroup({
    name: "Đà Lạt",
    members: ["An", "Bình", "Chi"],
    receiving_account_id: account.id,
    ...(dates ? { start_date: "2027-01-10", end_date: "2027-01-12" } : {}),
  });
  const repo = createGroupExpenseRepository(d());
  for (const e of expenses) {
    await repo.createGroupExpense({
      groupId: g.id,
      amount: e.amount,
      payerMemberId: g.members[e.payer ?? 0].id,
      splitMode: "equal",
      shares: g.members.map((m) => ({ memberId: m.id })),
      occurredAt: e.at,
      categoryId: cat(e.category),
      note: e.note,
    });
  }
  return g;
}

const DA_LAT: Expense[] = [
  { note: "Khách sạn", amount: 2_400_000, category: "Lưu trú", at: "2027-01-10T05:00:00Z" },
  { note: "Lẩu", amount: 800_000, category: "Ăn uống", at: "2027-01-11T12:00:00Z", payer: 1 },
  { note: "Cà phê", amount: 120_000, category: "Ăn uống", at: "2027-01-11T02:00:00Z", payer: 1 },
];

async function openGroup(id: string) {
  await renderRouter("./app", { initialUrl: `/group/${id}` });
  await screen.findByTestId("group-total");
}
async function openRecap(id: string) {
  await renderRouter("./app", { initialUrl: `/group/recap?id=${id}` });
  await screen.findByTestId("trip-recap-image");
}

const textOf = (id: string): string => {
  const read = (n: unknown): string =>
    typeof n === "string"
      ? n
      : Array.isArray(n)
        ? n.map(read).join(" ")
        : n && typeof n === "object" && "children" in n
          ? read((n as { children: unknown }).children)
          : "";
  return read(screen.getByTestId(id)).replace(/\s+/g, " ").trim();
};
const styleOf = (id: string) => StyleSheet.flatten(screen.getByTestId(id).props.style);

describe("#584 Nhìn lại chuyến đi", () => {
  it("AC1: a group with no expenses has no entry", async () => {
    const g = await seedTrip([]);
    await openGroup(g.id);
    await screen.findByTestId("group-expenses-empty");
    expect(screen.queryByTestId("group-recap")).toBeNull();
    expect(screen.queryByText(/Nhìn lại chuyến đi/)).toBeNull();
  });

  it("the entry in Chi tiết nhóm opens the recap", async () => {
    const g = await seedTrip(DA_LAT);
    await openGroup(g.id);
    const entry = await screen.findByTestId("group-recap");
    expect(entry).toHaveTextContent("Nhìn lại chuyến đi ›");
    expect(StyleSheet.flatten(entry.props.style).minHeight).toBe(44);
    await fireEvent.press(entry);
    await screen.findByTestId("trip-recap-image");
    expect(screen).toHavePathname("/group/recap");
    expect(screen).toHaveSearchParams({ id: g.id });
  });

  it("AC2: shows every highlight of the Đà Lạt trip", async () => {
    const g = await seedTrip(DA_LAT);
    await openRecap(g.id);
    expect(textOf("trip-recap-name")).toBe("Đà Lạt");
    expect(textOf("trip-recap-meta")).toBe("10–12/01 · 4 người · 3 khoản chi");
    expect(textOf("trip-recap-total")).toBe("3.320.000đ");
    expect(textOf("trip-recap-average")).toBe("mỗi người 830.000đ");
    expect(textOf("trip-recap-payer")).toBe("Ứng tiền nhiều nhất Tôi 2.400.000đ");
    expect(textOf("trip-recap-day")).toBe("Ngày chi nhiều nhất Chủ nhật, 10/01 2.400.000đ");
    expect(textOf("trip-recap-largest")).toBe("Khoản lớn nhất Khách sạn 2.400.000đ");
    expect(textOf("trip-recap-meal")).toBe("Bữa đắt nhất Lẩu 800.000đ");
    expect(textOf("trip-recap-category-0")).toBe("Lưu trú 2.400.000đ");
    expect(textOf("trip-recap-category-1")).toBe("Ăn uống 920.000đ");
    expect(screen.queryByTestId("trip-recap-category-2")).toBeNull();
    expect(styleOf("trip-recap-bar-0")).toMatchObject({ flex: 2_400_000, backgroundColor: chartColors[0] });
    expect(styleOf("trip-recap-bar-1")).toMatchObject({ flex: 920_000, backgroundColor: chartColors[1] });
  });

  it("AC3: no Ăn uống expense and no dates hides those two items only", async () => {
    const g = await seedTrip([DA_LAT[0]], false);
    await openRecap(g.id);
    expect(screen.queryByTestId("trip-recap-meal")).toBeNull();
    expect(screen.queryByText("Bữa đắt nhất")).toBeNull();
    expect(textOf("trip-recap-meta")).toBe("4 người · 1 khoản chi");
    for (const id of ["payer", "day", "largest", "categories"])
      expect(screen.getByTestId(`trip-recap-${id}`)).toBeTruthy();
  });

  it("an expense without a note is named after its category", async () => {
    const g = await seedTrip([{ ...DA_LAT[0], note: "" }]);
    await openRecap(g.id);
    expect(textOf("trip-recap-largest")).toBe("Khoản lớn nhất Lưu trú 2.400.000đ");
  });

  it("AC4: has no account number and no debt text", async () => {
    const g = await seedTrip(DA_LAT);
    await openRecap(g.id);
    const text = textOf("screen-trip-recap");
    expect(text).toContain("3.320.000đ");
    expect(text).not.toContain(ACCOUNT_NO);
    expect(text).not.toContain(ACCOUNT_NO.slice(-4));
    expect(text).not.toMatch(/TPBank|LE HOANG|STK|nợ|phải chịu|cần trả|còn phải thu|còn được nhận|trả Tôi/i);
    // Each person owes 830.000đ; only the average line may show that number.
    expect(text.match(/830\.000đ/g)).toHaveLength(1);
  });

  it.each(["light", "dark"] as const)("AC5: uses the design tokens in the %s theme", async (scheme) => {
    useThemeStore.setState({ preference: scheme, hydrated: true });
    const { colors, pastels } = tokensFor(scheme);
    const g = await seedTrip(DA_LAT);
    await openRecap(g.id);
    expect(styleOf("screen-trip-recap").backgroundColor).toBe(colors.background);
    expect(styleOf("trip-recap-image")).toMatchObject({ backgroundColor: colors.surface, borderRadius: 20 });
    expect(screen.getByTestId("trip-recap-image").props.collapsable).toBe(false);
    expect(styleOf("trip-recap-total")).toMatchObject({ color: colors.onPrimary, fontSize: 34 });
    expect(styleOf("trip-recap-payer").backgroundColor).toBe(pastels.blue.bg);
    expect(styleOf("trip-recap-day").backgroundColor).toBe(pastels.orange.bg);
    expect(styleOf("trip-recap-largest").backgroundColor).toBe(pastels.violet.bg);
    expect(styleOf("trip-recap-meal").backgroundColor).toBe(pastels.pink.bg);
    const label = within(screen.getByTestId("trip-recap-meal")).getByText("Bữa đắt nhất");
    expect(StyleSheet.flatten(label.props.style).color).toBe(colors.textMuted);
  });

  it("shows a skeleton first, then the recap", async () => {
    const g = await seedTrip(DA_LAT);
    let release = () => {};
    mockGate = new Promise((resolve) => (release = resolve));
    await renderRouter("./app", { initialUrl: `/group/recap?id=${g.id}` });
    expect(await screen.findByTestId("trip-recap-skeleton")).toBeTruthy();
    expect(screen.queryByTestId("trip-recap-image")).toBeNull();
    release();
    mockGate = null;
    await screen.findByTestId("trip-recap-image");
    expect(screen.queryByTestId("trip-recap-skeleton")).toBeNull();
  });

  it("handles a group with no expenses and a missing group", async () => {
    const g = await seedTrip([]);
    await renderRouter("./app", { initialUrl: `/group/recap?id=${g.id}` });
    await waitFor(() => expect(screen.getByText("Chưa có chi tiêu nào")).toBeTruthy());
    await screen.unmount();
    await renderRouter("./app", { initialUrl: "/group/recap?id=missing" });
    await waitFor(() => expect(screen.getByText("Không tìm thấy nhóm")).toBeTruthy());
  });

  describe("#585 Chia sẻ ảnh", () => {
    beforeEach(() => {
      jest.clearAllMocks();
      (Sharing.isAvailableAsync as jest.Mock).mockResolvedValue(true);
      (Sharing.shareAsync as jest.Mock).mockResolvedValue(undefined);
      jest.spyOn(Alert, "alert").mockImplementation(() => {});
    });
    afterEach(() => jest.restoreAllMocks());

    it("AC1: captures the recap image and opens the share sheet with the PNG", async () => {
      const g = await seedTrip(DA_LAT);
      await openRecap(g.id);
      expect(screen.getByText("Chia sẻ ảnh")).toBeTruthy();
      await fireEvent.press(screen.getByTestId("trip-recap-share"));
      await waitFor(() => expect(Sharing.shareAsync).toHaveBeenCalledTimes(1));
      expect(captureRef).toHaveBeenCalledTimes(1);
      expect((captureRef as jest.Mock).mock.calls[0][1]).toMatchObject({ format: "png", result: "tmpfile" });
      expect(Sharing.shareAsync).toHaveBeenCalledWith(
        "file:///cache/capture.png",
        expect.objectContaining({ mimeType: "image/png" }),
      );
      expect(textOf("trip-recap-total")).toBe("3.320.000đ");
    });

    it("AC2: the captured picture holds no account number, bank or debt text", async () => {
      const g = await seedTrip(DA_LAT);
      await openRecap(g.id);
      const text = textOf("trip-recap-image");
      expect(text).toContain("3.320.000đ");
      expect(text).not.toContain(ACCOUNT_NO);
      expect(text).not.toMatch(/TPBank|LE HOANG|STK|nợ|phải chịu|cần trả|trả lại|còn phải thu/i);
    });

    it("AC4: an error alerts, keeps the recap and lets the user retry", async () => {
      (Sharing.shareAsync as jest.Mock).mockRejectedValueOnce(new Error("boom"));
      const g = await seedTrip(DA_LAT);
      await openRecap(g.id);
      await fireEvent.press(screen.getByTestId("trip-recap-share"));
      await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith("Không tạo được ảnh. Thử lại nhé."));
      expect(screen.getByTestId("trip-recap-image")).toBeTruthy();
      await fireEvent.press(screen.getByTestId("trip-recap-share"));
      await waitFor(() => expect(Sharing.shareAsync).toHaveBeenCalledTimes(2));
      expect(Alert.alert).toHaveBeenCalledTimes(1);
    });

    it("AC4: unavailable sharing alerts and stays usable", async () => {
      (Sharing.isAvailableAsync as jest.Mock).mockResolvedValue(false);
      const g = await seedTrip(DA_LAT);
      await openRecap(g.id);
      await fireEvent.press(screen.getByTestId("trip-recap-share"));
      await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith("Máy này không hỗ trợ chia sẻ."));
      expect(Sharing.shareAsync).not.toHaveBeenCalled();
      expect(screen.getByTestId("trip-recap-image")).toBeTruthy();
    });

    it("AC4: cancelling the sheet shows no alert", async () => {
      const g = await seedTrip(DA_LAT);
      await openRecap(g.id);
      await fireEvent.press(screen.getByTestId("trip-recap-share"));
      await waitFor(() => expect(Sharing.shareAsync).toHaveBeenCalled());
      expect(Alert.alert).not.toHaveBeenCalled();
    });

    it("a double tap shares once", async () => {
      const g = await seedTrip(DA_LAT);
      await openRecap(g.id);
      const button = screen.getByTestId("trip-recap-share");
      await act(async () => {
        void fireEvent.press(button);
        void fireEvent.press(button);
      });
      await waitFor(() => expect(Sharing.shareAsync).toHaveBeenCalledTimes(1));
      expect(captureRef).toHaveBeenCalledTimes(1);
    });

    it("has no share button without a recap", async () => {
      const g = await seedTrip([]);
      await renderRouter("./app", { initialUrl: `/group/recap?id=${g.id}` });
      await waitFor(() => expect(screen.getByText("Chưa có chi tiêu nào")).toBeTruthy());
      expect(screen.queryByTestId("trip-recap-share")).toBeNull();
    });
  });
});
