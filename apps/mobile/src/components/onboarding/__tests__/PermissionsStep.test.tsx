import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { AppState, Platform, type AppStateStatus } from "react-native";

import { PermissionRow } from "@/components/onboarding/PermissionRow";
import { PermissionsStep } from "@/components/onboarding/PermissionsStep";
import { setPermissionAdapter, type PermissionAdapter } from "@/lib/permissions";

jest.mock("@/theme/ThemeProvider", () => ({ useTheme: () => require("@/theme/tokens").tokensFor("light") }));

function fakeAdapter(initial: Record<string, "undetermined" | "granted" | "denied">) {
  const adapter: PermissionAdapter & { get: jest.Mock; request: jest.Mock; openSettings: jest.Mock } = {
    get: jest.fn(async (k) => ({ status: initial[k] ?? "undetermined", canAskAgain: true })),
    request: jest.fn(async (_k) => ({ status: "granted" as const, granted: true })),
    openSettings: jest.fn(async () => undefined),
  };
  setPermissionAdapter(adapter);
  return adapter;
}

const setOS = (os: string) => Object.defineProperty(Platform, "OS", { get: () => os, configurable: true });

afterEach(() => {
  setPermissionAdapter(null);
  setOS("ios");
});

async function renderStep(onNext = jest.fn(), onSkip = jest.fn(), onBack = jest.fn()) {
  await render(<PermissionsStep onNext={onNext} onSkip={onSkip} onBack={onBack} />);
  await waitFor(() => expect(screen.queryByTestId("perm-ask-camera")).toBeTruthy());
  return { onNext, onSkip, onBack };
}

describe("PermissionsStep rows", () => {
  it.each(["ios", "android"])("%s shows exactly camera, photos and microphone", async (os) => {
    fakeAdapter({});
    setOS(os);
    await renderStep();
    expect(screen.getByTestId("perm-row-camera")).toBeTruthy();
    expect(screen.getByTestId("perm-row-photos")).toBeTruthy();
    expect(screen.getByTestId("perm-row-microphone")).toBeTruthy();
    expect(screen.queryByTestId("perm-row-bank-notif")).toBeNull();
    expect(screen.queryByText("Thông báo ngân hàng")).toBeNull();
  });
});

describe("PermissionsStep", () => {
  it("renders copy and three rows without requesting anything", async () => {
    const adapter = fakeAdapter({});
    await renderStep();
    expect(screen.getByText("Cho phép những gì cần")).toBeTruthy();
    expect(screen.getByText("Bước 3/4")).toBeTruthy();
    expect(screen.getByText("Camera")).toBeTruthy();
    expect(screen.getByText("Ảnh")).toBeTruthy();
    expect(screen.getByText("Micro & giọng nói")).toBeTruthy();
    expect(screen.getByText("Quét mã QR thanh toán, chụp bill.")).toBeTruthy();
    expect(screen.getByText("Nói với Mate “An trả lẩu 800k” để ghi nhanh.")).toBeTruthy();
    expect(screen.getByText(/Mỗi nút mở hộp thoại/)).toBeTruthy();
    expect(screen.queryByText("Thông báo ngân hàng")).toBeNull();
    expect(screen.getByTestId("perm-ask-photos")).toBeTruthy();
    expect(screen.getByTestId("perm-ask-microphone")).toBeTruthy();
    expect(adapter.request).not.toHaveBeenCalled();
    expect(adapter.get).toHaveBeenCalledTimes(3);
  });

  it("requests camera once even on double tap, then shows Đã bật", async () => {
    const adapter = fakeAdapter({});
    let release: () => void = () => undefined;
    adapter.request.mockImplementation(
      () => new Promise((resolve) => (release = () => resolve({ status: "granted" }))),
    );
    await renderStep();
    const button = screen.getByTestId("perm-ask-camera");
    await fireEvent.press(button);
    await fireEvent.press(button);
    await act(async () => release());
    await waitFor(() => expect(screen.getByTestId("perm-granted-camera")).toBeTruthy());
    expect(adapter.request).toHaveBeenCalledTimes(1);
    expect(adapter.request).toHaveBeenCalledWith("camera");
    expect(screen.getByText("Đã bật")).toBeTruthy();
  });

  it("requests photos through the module", async () => {
    const adapter = fakeAdapter({});
    await renderStep();
    await fireEvent.press(screen.getByTestId("perm-ask-photos"));
    await waitFor(() => expect(adapter.request).toHaveBeenCalledWith("photos"));
  });

  it("denied row opens settings and never re-requests", async () => {
    const adapter = fakeAdapter({ photos: "denied" });
    await renderStep();
    await waitFor(() => expect(screen.getByTestId("perm-settings-photos")).toBeTruthy());
    await fireEvent.press(screen.getByTestId("perm-settings-photos"));
    expect(adapter.openSettings).toHaveBeenCalledTimes(1);
    expect(adapter.request).not.toHaveBeenCalled();
  });

  it("shows Đã bật after the permission is turned on in Settings, without requesting", async () => {
    const statuses: Record<string, "undetermined" | "granted" | "denied"> = { photos: "denied" };
    const adapter = fakeAdapter(statuses);
    const listen = AppState.addEventListener as jest.Mock;
    listen.mockClear();
    await renderStep();
    const listeners = listen.mock.calls.filter(([type]) => type === "change").map(([, cb]) => cb);
    const emit = (state: AppStateStatus) => act(async () => listeners.forEach((cb) => cb(state)));
    await waitFor(() => expect(screen.getByTestId("perm-settings-photos")).toBeTruthy());
    statuses.photos = "granted";
    await emit("background");
    expect(screen.getByTestId("perm-settings-photos")).toBeTruthy();
    await emit("active");
    await waitFor(() => expect(screen.getByTestId("perm-granted-photos")).toBeTruthy());
    expect(screen.getByTestId("perm-ask-camera")).toBeTruthy();
    expect(adapter.request).not.toHaveBeenCalled();
  });

  it("Quay lại, Để sau and Tiếp tục only navigate", async () => {
    const adapter = fakeAdapter({});
    const { onNext, onSkip, onBack } = await renderStep();
    await fireEvent.press(screen.getByLabelText("Quay lại"));
    expect(onBack).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByTestId("perm-skip"));
    await fireEvent.press(screen.getByTestId("perm-next"));
    expect(onSkip).toHaveBeenCalledTimes(1);
    expect(onNext).toHaveBeenCalledTimes(1);
    expect(adapter.request).not.toHaveBeenCalled();
    await act(async () => undefined);
  });
});

describe("PermissionRow", () => {
  const base = {
    id: "camera",
    icon: null,
    label: "Camera",
    description: "d",
    onAsk: jest.fn(),
    onOpenSettings: jest.fn(),
  };
  it("not asked shows Tiếp tục", async () => {
    await render(<PermissionRow {...base} state="not_asked" />);
    expect(screen.getByTestId("perm-ask-camera")).toBeTruthy();
  });
  it("granted shows a non-pressable Đã bật chip", async () => {
    await render(<PermissionRow {...base} state="granted" />);
    expect(screen.getByText("Đã bật")).toBeTruthy();
    expect(screen.queryByTestId("perm-ask-camera")).toBeNull();
  });
  it("denied shows Mở Cài đặt", async () => {
    await render(<PermissionRow {...base} state="denied" />);
    await fireEvent.press(screen.getByTestId("perm-settings-camera"));
    expect(base.onOpenSettings).toHaveBeenCalled();
  });
});
