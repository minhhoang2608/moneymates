import { QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import { AddExpenseSheet } from "../AddExpenseSheet";
import { setApiAdapter } from "@/api/adapter";
import { ApiError } from "@/api/errors";
import { queryClient } from "@/api/QueryProvider";
import { createAppSettingRepository, createGroupRepository } from "@/db/repositories";
import { transactions } from "@/db/schema";
import type { AnyDb } from "@/db/seed";
import { BILL_PRIVACY_KEY } from "@/lib/bill/constants";
import { setBillImageSource } from "@/lib/bill/imageSource";
import { useAddExpenseDraft } from "@/stores/addExpenseDraft";
import { catId, setup } from "@/testing/repoTestUtils";
import { camera, tokensFor } from "@/theme/tokens";

let mockScheme: "light" | "dark" = "light";
jest.mock("@/theme/ThemeProvider", () => ({ useTheme: () => require("@/theme/tokens").tokensFor(mockScheme) }));

const mockTakePicture = jest.fn(async () => ({ uri: "file:///shot.jpg", width: 1000, height: 1500 }));
const mockPermission = { granted: true, canAskAgain: true };
let mockTorch = false;
jest.mock("expo-camera", () => {
  const React = require("react");
  const { View } = require("react-native");
  return {
    CameraView: ({
      ref,
      onCameraReady,
      enableTorch,
    }: {
      ref: React.Ref<unknown>;
      onCameraReady: () => void;
      enableTorch: boolean;
    }) => {
      mockTorch = enableTorch;
      React.useImperativeHandle(ref, () => ({ takePictureAsync: mockTakePicture }));
      // eslint-disable-next-line react-hooks/exhaustive-deps
      React.useEffect(() => onCameraReady(), []);
      return <View testID="camera-view" />;
    },
    Camera: {
      getCameraPermissionsAsync: jest.fn(async () => mockPermission),
      requestCameraPermissionsAsync: jest.fn(async () => mockPermission),
    },
  };
});
jest.setTimeout(20000);

const BILL = {
  amount: 345_000,
  currency: "VND",
  shop: "Bánh căn Nhà Chung",
  date: "2025-11-22",
  category: "Ăn uống",
  uncertain: ["date", "amount"],
};
const postMultipart = jest.fn();
const getFeatures = jest.fn();
const features = (on: boolean) => ({ ai_enabled: on, ai_parse_text: on, ai_parse_bill: on });

beforeEach(() => {
  mockScheme = "light";
  Object.assign(mockPermission, { granted: true, canAskAgain: true });
  delete process.env.EXPO_PUBLIC_E2E;
  jest.clearAllMocks();
  queryClient.clear();
  postMultipart.mockReset().mockResolvedValue(BILL);
  getFeatures.mockReset().mockResolvedValue(features(true));
  setApiAdapter({ get: getFeatures, post: jest.fn(), postMultipart } as never);
  setBillImageSource({ capture: jest.fn(), pick: async () => "file:///pick.jpg" });
  useAddExpenseDraft.getState().reset();
});
afterEach(() => {
  setApiAdapter(null);
  setBillImageSource(null);
  queryClient.clear();
});

async function openBill({
  accepted = true,
  group = "Nhóm test",
  currency,
}: { accepted?: boolean; group?: string; currency?: string } = {}) {
  const onClose = jest.fn();
  const s = setup(() => (
    <QueryClientProvider client={queryClient}>
      <AddExpenseSheet onClose={onClose} />
    </QueryClientProvider>
  ));
  const db = s.db as unknown as AnyDb;
  await createGroupRepository(db).createGroup({ name: group, members: ["An"], ...(currency ? { currency } : {}) });
  if (accepted) await createAppSettingRepository(db).set(BILL_PRIVACY_KEY, true);
  await s.mount();
  await screen.findByTestId("payer-picker");
  await waitFor(() => expect(screen.getAllByTestId(/^payer-/).length).toBeGreaterThan(1));
  await screen.findByTestId(`category-chip-${catId("Khác")}`);
  return { ...s, onClose };
}

const toBill = () => fireEvent.press(screen.getByTestId("entry-mode-bill"));

async function capture() {
  await toBill();
  await waitFor(() => expect(screen.getByTestId("bill-capture").props.accessibilityState.disabled).toBe(false));
  await fireEvent.press(screen.getByTestId("bill-capture"));
}

const chipOn = (name: string) =>
  screen.getByTestId(`category-chip-${catId(name)}`).props.accessibilityState.selected as boolean;

describe("Chụp bill", () => {
  it("AC1: a photo fills total, shop, date and category, and is saved with the expense", async () => {
    const { db, onClose } = await openBill();
    await capture();
    await screen.findByTestId("bill-photo-card");
    expect(screen.getByTestId("amount-input").props.value).toBe("345000");
    expect(screen.getByTestId("amount-preview")).toHaveTextContent("345.000đ");
    expect(screen.getByTestId("note-input").props.value).toBe("Bánh căn Nhà Chung");
    expect(screen.getByTestId("datetime-row")).toHaveTextContent(/22\/11\/2025/);
    expect(chipOn("Ăn uống")).toBe(true);
    // The shot is compressed before the upload.
    expect(screen.getByTestId("bill-photo").props.source.uri).toBe("file:///shot.jpg#compressed-thumb.jpg");

    await fireEvent.press(screen.getByTestId("save-button"));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    const [row] = await db.select().from(transactions);
    expect(row).toMatchObject({ amount: 345_000, note: "Bánh căn Nhà Chung", source: "bill" });
    expect(row.photo_uri).toMatch(/attachments\/.+/);
    expect(new Date(row.occurred_at).getDate()).toBe(22);
  });

  it("AC1: Chụp lại opens the camera again and the new bill replaces the old one", async () => {
    await openBill();
    await capture();
    await fireEvent.press(await screen.findByTestId("bill-retake"));
    expect(screen.getByTestId("bill-camera")).toBeTruthy();
    postMultipart.mockResolvedValue({ ...BILL, amount: 99_000, uncertain: [] });
    await fireEvent.press(screen.getByTestId("bill-pick"));
    await screen.findByTestId("bill-photo-card");
    expect(screen.getByTestId("amount-input").props.value).toBe("99000");
    expect(screen.getByTestId("bill-photo").props.source.uri).toBe("file:///pick-thumb.jpg");
    // No thumbnail on disk: the card falls back to the photo.
    await fireEvent(screen.getByTestId("bill-photo"), "error");
    expect(screen.getByTestId("bill-photo").props.source.uri).toBe("file:///pick.jpg");
    expect(screen.queryByTestId(/^check-/)).toBeNull();
  });

  it("#977 AC1/AC2/AC6: when a second photo can't be read, nothing of the first bill is left", async () => {
    await openBill();
    await capture();
    await screen.findByTestId("bill-photo-card");
    await fireEvent.press(await screen.findByTestId("bill-retake"));
    postMultipart.mockRejectedValue(new ApiError("timeout"));
    await fireEvent.press(screen.getByTestId("bill-pick"));
    await screen.findByTestId("bill-notice");
    expect(screen.getByTestId("bill-photo").props.source.uri).toBe("file:///pick-thumb.jpg");
    expect(screen.getByTestId("amount-input").props.value).toBe("");
    expect(screen.getByTestId("note-input").props.value).toBe("");
    expect(screen.queryByTestId(/^check-/)).toBeNull();
  });

  it("#977 AC3/AC6: a second bill without a shop does not keep the first name", async () => {
    await openBill();
    await capture();
    await screen.findByTestId("bill-photo-card");
    expect(screen.getByTestId("note-input").props.value).toBe("Bánh căn Nhà Chung");
    await fireEvent.press(await screen.findByTestId("bill-retake"));
    postMultipart.mockResolvedValue({ ...BILL, shop: null, amount: 20_000, uncertain: [] });
    await fireEvent.press(screen.getByTestId("bill-pick"));
    await waitFor(() => expect(screen.getByTestId("amount-input").props.value).toBe("20000"));
    expect(screen.getByTestId("note-input").props.value).toBe("");
  });

  it("#977 AC4: a name typed by hand stays after Chụp lại", async () => {
    postMultipart.mockResolvedValue({ ...BILL, shop: null, uncertain: [] });
    await openBill();
    await fireEvent.changeText(screen.getByTestId("note-input"), "Cơm trưa");
    await capture();
    await screen.findByTestId("bill-photo-card");
    await fireEvent.press(await screen.findByTestId("bill-retake"));
    postMultipart.mockRejectedValue(new ApiError("timeout"));
    await fireEvent.press(screen.getByTestId("bill-pick"));
    await screen.findByTestId("bill-notice");
    expect(screen.getByTestId("note-input").props.value).toBe("Cơm trưa");
    expect(screen.getByTestId("amount-input").props.value).toBe("");
  });

  it("#977 AC5: closing the picker without a photo leaves the form as it was", async () => {
    await openBill();
    await capture();
    await screen.findByTestId("bill-photo-card");
    await fireEvent.press(await screen.findByTestId("bill-retake"));
    setBillImageSource({ capture: jest.fn(), pick: async () => null });
    await fireEvent.press(screen.getByTestId("bill-pick"));
    await fireEvent.press(screen.getByTestId("entry-mode-manual"));
    expect(screen.getByTestId("amount-input").props.value).toBe("345000");
    expect(screen.getByTestId("note-input").props.value).toBe("Bánh căn Nhà Chung");
    expect(postMultipart).toHaveBeenCalledTimes(1);
  });

  it("#810 AC1/AC2/AC5: Đọc lại resends the same photo without the camera and keeps typed values", async () => {
    postMultipart.mockRejectedValue(new ApiError("ai_unavailable"));
    await openBill();
    await fireEvent.changeText(screen.getByTestId("amount-input"), "50k");
    await fireEvent.changeText(screen.getByTestId("note-input"), "Cơm trưa");
    await capture();
    await screen.findByTestId("bill-notice");
    expect(screen.getByTestId("bill-retake")).toBeTruthy();
    expect(screen.getByTestId("amount-input").props.value).toBe("50k");
    expect(postMultipart).toHaveBeenCalledTimes(1);

    // Fails again: typed values are still there.
    await fireEvent.press(screen.getByTestId("bill-reread"));
    await waitFor(() => expect(postMultipart).toHaveBeenCalledTimes(2));
    await screen.findByTestId("bill-notice");
    expect(screen.queryByTestId("bill-camera")).toBeNull();
    expect(screen.getByTestId("amount-input").props.value).toBe("50k");
    expect(screen.getByTestId("note-input").props.value).toBe("Cơm trưa");

    // Succeeds with no shop: the typed name stays.
    postMultipart.mockResolvedValue({ ...BILL, shop: null, amount: null, uncertain: [] });
    await fireEvent.press(screen.getByTestId("bill-reread"));
    await waitFor(() => expect(postMultipart).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(screen.queryByTestId("bill-notice")).toBeNull());
    expect(screen.queryByTestId("bill-reread")).toBeNull();
    expect(screen.getByTestId("amount-input").props.value).toBe("50k");
    expect(screen.getByTestId("note-input").props.value).toBe("Cơm trưa");
    const sent = postMultipart.mock.calls.map((c) => (c[1].get ? c[1].get("image") : null));
    expect(sent[0]).toEqual(sent[1]);
  });

  it("#810 AC3: the accessibility label has exactly one full stop", async () => {
    postMultipart.mockRejectedValue(new ApiError("ai_unavailable"));
    await openBill();
    await capture();
    await screen.findByTestId("bill-notice");
    const label = screen.getByTestId("bill-photo-open").props.accessibilityLabel as string;
    expect(label).not.toContain("..");
    expect(label.endsWith(". Chạm để xem ảnh")).toBe(true);
  });

  it("the photo opens full screen", async () => {
    await openBill();
    await capture();
    await fireEvent.press(await screen.findByTestId("bill-photo-open"));
    await fireEvent.press(await screen.findByTestId("bill-photo-close"));
    expect(screen.getByTestId("bill-photo-card")).toBeTruthy();
  });

  it("AC2: only the uncertain fields say Kiểm tra lại, until they are edited", async () => {
    await openBill();
    await capture();
    expect(await screen.findByTestId("check-date")).toHaveTextContent("Kiểm tra lại");
    expect(screen.getByTestId("check-amount")).toBeTruthy();
    expect(screen.queryByTestId("check-shop")).toBeNull();
    expect(screen.queryByTestId("check-category")).toBeNull();
    await fireEvent.changeText(screen.getByTestId("amount-input"), "350k");
    expect(screen.queryByTestId("check-amount")).toBeNull();
    expect(screen.getByTestId("check-date")).toBeTruthy();
  });

  it.each([
    ["quota_exceeded", "Bạn đã dùng hết lượt AI hôm nay. Vui lòng nhập tay."],
    ["timeout", "Máy chủ phản hồi quá lâu. Vui lòng thử lại."],
  ] as const)("AC3: %s keeps the photo, says why, and the form works with Khác", async (code, message) => {
    postMultipart.mockRejectedValue(new ApiError(code));
    const { db, onClose } = await openBill();
    await capture();
    expect(await screen.findByTestId("bill-notice")).toHaveTextContent(message);
    expect(chipOn("Khác")).toBe(true);
    await fireEvent.changeText(screen.getByTestId("amount-input"), "50k");
    await fireEvent.press(screen.getByTestId("save-button"));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    const [row] = await db.select().from(transactions);
    expect(row).toMatchObject({ amount: 50_000, category_id: catId("Khác"), source: "bill" });
    expect(row.photo_uri).toBeTruthy();
  });

  it("AC4: with the AI off it says why, a tap asks the server again, and Voice still opens", async () => {
    getFeatures.mockResolvedValue(features(false));
    await openBill();
    await toBill();
    await waitFor(() =>
      expect(screen.getByTestId("bill-unavailable-reason")).toHaveTextContent("Tính năng AI đang tắt trên máy chủ."),
    );
    await fireEvent.press(screen.getByTestId("entry-mode-voice"));
    expect(screen.getByTestId("voice-pane")).toBeTruthy();
    await toBill();
    getFeatures.mockResolvedValue(features(true));
    const asked = getFeatures.mock.calls.length;
    await fireEvent.press(screen.getByTestId("bill-recheck"));
    expect(await screen.findByTestId("bill-camera")).toBeTruthy();
    expect(getFeatures.mock.calls.length).toBe(asked + 1);
  });

  it("AC5: Nhập tay thay vì chờ keeps the draft, and a late answer changes nothing", async () => {
    let answer: (v: unknown) => void = () => {};
    postMultipart.mockReturnValue(new Promise((r) => (answer = r)));
    await openBill();
    await fireEvent.changeText(screen.getByTestId("amount-input"), "50k");
    await fireEvent.changeText(screen.getByTestId("note-input"), "Cà phê");
    await capture();
    await fireEvent.press(await screen.findByTestId("bill-manual-instead"));
    await act(async () => answer(BILL));
    expect(screen.getByTestId("amount-input").props.value).toBe("50k");
    expect(screen.getByTestId("note-input").props.value).toBe("Cà phê");
    expect(screen.queryByTestId("bill-photo-card")).toBeNull();
  });

  it("keeps the reading state while the server retries, and a late failure after Nhập tay changes nothing", async () => {
    let fail: (e: unknown) => void = () => {};
    postMultipart.mockReturnValue(new Promise((_, rej) => (fail = rej)));
    await openBill();
    await capture();
    expect(await screen.findByTestId("bill-reading")).toBeTruthy();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(screen.getByTestId("bill-reading")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("bill-manual-instead"));
    expect(screen.queryByTestId("bill-reading")).toBeNull();
    await act(async () => fail(new ApiError("ai_unavailable", 502)));
    expect(screen.queryByTestId("bill-reading")).toBeNull();
    expect(screen.queryByTestId("bill-photo-card")).toBeNull();
  });

  it("asks before the first photo is sent to the AI", async () => {
    const { db } = await openBill({ accepted: false });
    await toBill();
    await fireEvent.press(await screen.findByTestId("bill-accept"));
    expect(screen.getByTestId("bill-camera")).toBeTruthy();
    await waitFor(async () =>
      expect(await createAppSettingRepository(db as unknown as AnyDb).get(BILL_PRIVACY_KEY)).toBe(true),
    );
  });

  it("the flash button turns the light on and off", async () => {
    await openBill();
    await toBill();
    await screen.findByTestId("camera-view");
    expect(mockTorch).toBe(false);
    await fireEvent.press(screen.getByTestId("bill-flash"));
    expect(mockTorch).toBe(true);
    await fireEvent.press(screen.getByTestId("bill-flash"));
    expect(mockTorch).toBe(false);
  });

  it("without camera permission it says so and a photo can still be picked", async () => {
    Object.assign(mockPermission, { granted: false, canAskAgain: false });
    await openBill();
    await toBill();
    expect(await screen.findByTestId("bill-camera-denied")).toBeTruthy();
    expect(screen.getByTestId("bill-capture").props.accessibilityState.disabled).toBe(true);
    await fireEvent.press(screen.getByTestId("bill-pick"));
    expect(await screen.findByTestId("bill-photo-card")).toBeTruthy();
  });

  it("a failed shot can be tried again", async () => {
    mockTakePicture.mockRejectedValueOnce(new Error("camera"));
    await openBill();
    await capture();
    expect(await screen.findByTestId("bill-camera-error")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("bill-capture"));
    expect(await screen.findByTestId("bill-photo-card")).toBeTruthy();
  });

  it("the bill form offers Chia theo món in place of Lưu, thêm tiếp", async () => {
    await openBill();
    expect(screen.getByTestId("save-another-button")).toBeTruthy();
    await capture();
    await screen.findByTestId("bill-photo-card");
    expect(screen.getByTestId("bill-items-button")).toHaveTextContent("Chia theo món");
    expect(screen.queryByTestId("save-another-button")).toBeNull();
  });

  it.each(["light", "dark"] as const)("AC6: uses the %s tokens", async (scheme) => {
    mockScheme = scheme;
    const { colors } = tokensFor(scheme);
    await openBill();
    await capture();
    const style = (id: string) => StyleSheet.flatten(screen.getByTestId(id).props.style);
    await screen.findByTestId("bill-photo-card");
    expect(style("bill-photo-card").backgroundColor).toBe(colors.primarySoft);
    expect(style("check-date")).toMatchObject({ backgroundColor: colors.warningBg, color: colors.warningText });
  });
});

describe.each(["light", "dark"] as const)("the dark camera area (#761), %s", (scheme) => {
  beforeEach(() => {
    mockScheme = scheme;
    Object.assign(mockPermission, { granted: true, canAskAgain: true });
  });

  it("AC2, AC3: fills the space under the header with no strip, and scrolls (consent)", async () => {
    await openBill({ accepted: false });
    await toBill();
    const root = await screen.findByTestId("bill-privacy");
    const style = StyleSheet.flatten(root.props.style);
    expect(style.marginTop).toBeUndefined();
    expect(style.flex).toBe(1);
    expect(style.backgroundColor).toBe(camera.bg);
    const scroll = screen.getByTestId("bill-scroll");
    expect(StyleSheet.flatten(scroll.props.contentContainerStyle).flexGrow).toBe(1);
  });

  it("AC2, AC3: same in the no-permission state", async () => {
    Object.assign(mockPermission, { granted: false, canAskAgain: false });
    await openBill();
    await toBill();
    await screen.findByTestId("bill-camera-denied");
    const root = screen.getByTestId("bill-camera");
    const style = StyleSheet.flatten(root.props.style);
    expect(style.marginTop).toBeUndefined();
    expect(style.flex).toBe(1);
    expect(screen.getByTestId("bill-scroll")).toBeTruthy();
  });

  describe("#903 group currency", () => {
    const USD_BILL = {
      amount: 4235,
      currency: "USD",
      shop: "Diner",
      date: null,
      category: "Ăn uống",
      uncertain: [],
      items: [
        { name: "Burger", amount: 1500 },
        { name: "Pasta", amount: 1800 },
        { name: "Soda", amount: 450 },
      ],
      service_fee: 485,
      tax: null,
      discount: null,
      other_currency: null,
    };

    it("AC1: a USD bill fills 42,35 and saves integer cents", async () => {
      postMultipart.mockResolvedValue(USD_BILL);
      const { db, onClose } = await openBill({ group: "New York", currency: "USD" });
      await capture();
      await screen.findByTestId("bill-photo-card");
      const form = postMultipart.mock.calls[0][1] as FormData;
      expect([form.get("currency"), form.get("decimals")]).toEqual(["USD", "2"]);
      expect(screen.getByTestId("amount-input").props.value).toBe("42,35");
      expect(screen.getByTestId("amount-preview")).toHaveTextContent("42,35 USD");
      await fireEvent.press(screen.getByTestId("save-button"));
      await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
      const [row] = await db.select().from(transactions);
      expect(row).toMatchObject({ amount: 4235, currency: "USD" });
    });

    it("AC2: a bill in another currency asks the question and leaves the amount empty", async () => {
      postMultipart.mockResolvedValue({
        ...USD_BILL,
        amount: null,
        items: [],
        service_fee: null,
        currency: "THB",
        other_currency: "THB",
      });
      const { db, onClose } = await openBill({ group: "Bangkok", currency: "USD" });
      await capture();
      expect(await screen.findByTestId("bill-currency-question")).toHaveTextContent(
        "Nhóm Bangkok dùng USD. Khoản này hết bao nhiêu USD?",
      );
      expect(screen.getByTestId("amount-input").props.value).toBe("");
      await fireEvent.changeText(screen.getByTestId("amount-input"), "12,50");
      await waitFor(() => expect(screen.queryByTestId("bill-currency-question")).toBeNull());
      await fireEvent.press(screen.getByTestId("save-button"));
      await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
      const [row] = await db.select().from(transactions);
      expect(row).toMatchObject({ amount: 1250, currency: "USD" });
    });

    it.each(["ai_unavailable", "quota_exceeded", "network"] as const)(
      "AC3: %s keeps the USD form editable",
      async (code) => {
        postMultipart.mockRejectedValue(new ApiError(code));
        const { db, onClose } = await openBill({ group: "New York", currency: "USD" });
        await capture();
        await screen.findByTestId("bill-notice");
        await fireEvent.changeText(screen.getByTestId("amount-input"), "12,50");
        await fireEvent.press(screen.getByTestId("save-button"));
        await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
        const [row] = await db.select().from(transactions);
        expect(row).toMatchObject({ amount: 1250, currency: "USD" });
      },
    );
  });
});
