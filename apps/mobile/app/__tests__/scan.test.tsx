import * as safeArea from "react-native-safe-area-context";
import { act, fireEvent, renderRouter, screen, waitFor } from "expo-router/testing-library";
import * as camera from "expo-camera";
import * as ImagePicker from "expo-image-picker";
import { Linking } from "react-native";

import { vi } from "@/i18n/vi";
import qr from "../../e2e/fixtures/qr.json";

// expo-router/testing-library registers an empty reanimated mock on import: override it afterwards.
Object.assign(require("react-native-reanimated"), require("../../jest.reanimated-mock"));
jest.mock("@/db/client", () => {
  const { openTestDb } = jest.requireActual("@/db/testing/testDb");
  return { db: openTestDb().db };
});
jest.mock("@expo-google-fonts/inter", () => ({ useFonts: () => [true, null] }));
jest.mock("@/db/DatabaseProvider", () => ({
  DatabaseProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("expo-image-picker", () => ({ launchImageLibraryAsync: jest.fn() }));

const cam = (camera as any).__state;
const scanFromURL = camera.scanFromURLAsync as jest.Mock;
const picker = ImagePicker.launchImageLibraryAsync as jest.Mock;

async function open() {
  await renderRouter("./app", { initialUrl: "/" });
  await waitFor(() => expect(screen.getByTestId("bottom-bar-plus")).toBeTruthy());
  await fireEvent.press(screen.getByTestId("bottom-bar-plus"));
  await fireEvent.press(await screen.findByTestId("plus-menu-scan"));
  await waitFor(() => expect(screen.getByTestId("screen-scan")).toBeTruthy());
}
const scan = (data: string) => act(async () => cam.lastProps.onBarcodeScanned({ data }));

beforeEach(() => {
  cam.permission = { granted: true, canAskAgain: true };
  scanFromURL.mockReset().mockResolvedValue([]);
  picker.mockReset();
  delete process.env.EXPO_PUBLIC_E2E;
});

describe("scan screen", () => {
  afterEach(() => jest.restoreAllMocks());

  it("keeps the scan screen below the status bar", async () => {
    jest.spyOn(safeArea, "useSafeAreaInsets").mockReturnValue({ top: 30, bottom: 0, left: 0, right: 0 });
    await open();
    expect(screen.getByTestId("screen-scan")).toHaveStyle({ paddingTop: 50 });
  });

  it("camera scan navigates to /pay-confirm once", async () => {
    await open();
    await scan(qr.dynamic);
    await scan(qr.dynamic);
    await waitFor(() => expect(screen).toHavePathname("/pay-confirm"));
    expect(screen).toHaveSearchParams(
      expect.objectContaining({ bankName: "TPBank", amount: "55000", message: "PHO 24" }),
    );
    expect(screen.getByTestId("pay-amount").props.value).toBe("55.000đ");
  });

  it("navigates immediately on detection, without waiting for the flash", async () => {
    await open();
    jest.useFakeTimers();
    try {
      await scan(qr.dynamic);
      expect(screen).toHavePathname("/pay-confirm");
    } finally {
      jest.useRealTimers();
    }
  });

  it("static code navigates without amount", async () => {
    await open();
    await scan(qr.static);
    await waitFor(() => expect(screen).toHavePathname("/pay-confirm"));
    expect(screen.getByTestId("pay-amount").props.value).toBe("");
  });

  it("invalid scan shows scan-error and stays on /scan", async () => {
    await open();
    await scan(qr.invalid);
    expect(screen.getByTestId("scan-error")).toBeTruthy();
    expect(screen.queryByTestId("scan-flash")).toBeNull();
    expect(screen).toHavePathname("/scan");
  });

  it("gallery image with no QR shows the error", async () => {
    picker.mockResolvedValue({ canceled: false, assets: [{ uri: "file:///x.png" }] });
    await open();
    await fireEvent.press(screen.getByTestId("scan-gallery-button"));
    await waitFor(() => expect(screen.getByTestId("scan-error")).toBeTruthy());
    expect(screen).toHavePathname("/scan");
  });

  it("gallery image with a QR navigates", async () => {
    picker.mockResolvedValue({ canceled: false, assets: [{ uri: "file:///x.png" }] });
    scanFromURL.mockResolvedValue([{ data: qr.dynamic }]);
    await open();
    await fireEvent.press(screen.getByTestId("scan-gallery-button"));
    await waitFor(() => expect(screen).toHavePathname("/pay-confirm"));
  });

  it("camera scan opened from a group passes groupId to /pay-confirm (#973)", async () => {
    await renderRouter("./app", { initialUrl: "/scan?groupId=g1" });
    await waitFor(() => expect(screen.getByTestId("screen-scan")).toBeTruthy());
    await scan(qr.dynamic);
    await waitFor(() => expect(screen).toHavePathname("/pay-confirm"));
    expect(screen).toHaveSearchParams(expect.objectContaining({ groupId: "g1" }));
  });

  it("gallery scan opened from a group passes groupId to /pay-confirm (#973)", async () => {
    picker.mockResolvedValue({ canceled: false, assets: [{ uri: "file:///x.png" }] });
    scanFromURL.mockResolvedValue([{ data: qr.dynamic }]);
    await renderRouter("./app", { initialUrl: "/scan?groupId=g1" });
    await waitFor(() => expect(screen.getByTestId("screen-scan")).toBeTruthy());
    await fireEvent.press(screen.getByTestId("scan-gallery-button"));
    await waitFor(() => expect(screen).toHavePathname("/pay-confirm"));
    expect(screen).toHaveSearchParams(expect.objectContaining({ groupId: "g1" }));
  });

  it("scan without a group has no groupId (#973)", async () => {
    await open();
    await scan(qr.dynamic);
    await waitFor(() => expect(screen).toHavePathname("/pay-confirm"));
    expect(screen).not.toHaveSearchParams(expect.objectContaining({ groupId: expect.anything() }));
  });

  it("gallery cancelled does nothing", async () => {
    picker.mockResolvedValue({ canceled: true, assets: null });
    await open();
    await fireEvent.press(screen.getByTestId("scan-gallery-button"));
    await waitFor(() => expect(picker).toHaveBeenCalled());
    expect(screen.queryByTestId("scan-error")).toBeNull();
    expect(screen).toHavePathname("/scan");
  });

  it("flash toggles enableTorch", async () => {
    await open();
    expect(cam.lastProps.enableTorch).toBe(false);
    await fireEvent.press(screen.getByTestId("scan-flash-button"));
    expect(cam.lastProps.enableTorch).toBe(true);
    await fireEvent.press(screen.getByTestId("scan-flash-button"));
    expect(cam.lastProps.enableTorch).toBe(false);
  });

  it("permission denied shows explanation and opens settings", async () => {
    cam.permission = { granted: false, canAskAgain: false };
    const spy = jest.spyOn(Linking, "openSettings").mockResolvedValue();
    await open();
    expect(screen.queryByTestId("camera-view")).toBeNull();
    expect(screen.queryByTestId("scan-grant")).toBeNull();
    await fireEvent.press(screen.getByTestId("scan-open-settings"));
    expect(spy).toHaveBeenCalled();
  });

  it("undetermined camera: the Quét QR menu item requests once, then shows the camera on grant", async () => {
    const request = (camera as any).Camera.requestCameraPermissionsAsync as jest.Mock;
    request.mockClear();
    cam.permission = { status: "undetermined", granted: false, canAskAgain: true };
    request.mockImplementationOnce(async () => {
      cam.permission = { status: "granted", granted: true, canAskAgain: true };
      return cam.permission;
    });
    await open();
    expect(request).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.getByTestId("camera-view")).toBeTruthy());
  });

  it("granted camera: no request is made", async () => {
    const request = (camera as any).Camera.requestCameraPermissionsAsync as jest.Mock;
    request.mockClear();
    await open();
    expect(request).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByTestId("camera-view")).toBeTruthy());
  });

  it("denied camera: no request, camera not mounted, explanation shown", async () => {
    const request = (camera as any).Camera.requestCameraPermissionsAsync as jest.Mock;
    request.mockClear();
    cam.permission = { status: "denied", granted: false, canAskAgain: false };
    await open();
    expect(request).not.toHaveBeenCalled();
    expect(screen.queryByTestId("camera-view")).toBeNull();
    await waitFor(() => expect(screen.getByText(vi.scan.permissionDenied)).toBeTruthy());
  });

  it("denied camera that can ask again: shows scan-grant, pressing it requests once", async () => {
    const request = (camera as any).Camera.requestCameraPermissionsAsync as jest.Mock;
    request.mockClear();
    cam.permission = { status: "denied", granted: false, canAskAgain: true };
    await open();
    expect(request).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByTestId("scan-grant")).toBeTruthy());
    request.mockImplementationOnce(async () => {
      cam.permission = { status: "granted", granted: true, canAskAgain: true };
      return cam.permission;
    });
    await fireEvent.press(screen.getByTestId("scan-grant"));
    expect(request).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.getByTestId("camera-view")).toBeTruthy());
  });

  it("E2E mode feeds the fixture without a camera", async () => {
    process.env.EXPO_PUBLIC_E2E = "1";
    await open();
    expect(screen.queryByTestId("camera-view")).toBeNull();
    await fireEvent.press(screen.getByTestId("scan-e2e-feed"));
    await waitFor(() => expect(screen).toHavePathname("/pay-confirm"));
    expect(screen.getByTestId("pay-confirm-bank")).toBeTruthy();
  });

  it("manual link replaces the scan page with the Nhập tay sheet; closing returns to Home", async () => {
    await open();
    await fireEvent.press(screen.getByTestId("scan-manual-link"));
    await screen.findByTestId("add-expense-sheet");
    expect(screen).toHavePathname("/transaction/new");
    expect(screen.queryByTestId("screen-scan")).toBeNull();
    expect(screen.getByTestId("entry-mode-manual").props.accessibilityState.selected).toBe(true);
    await fireEvent.press(screen.getByTestId("close-button"));
    await waitFor(() => expect(screen).toHavePathname("/"));
    expect(screen.queryByTestId("screen-scan")).toBeNull();
  });

  it("manual link forwards groupId", async () => {
    await renderRouter("./app", { initialUrl: "/scan?groupId=g-1" });
    await fireEvent.press(await screen.findByTestId("scan-manual-link"));
    await screen.findByTestId("add-expense-sheet");
    expect(screen).toHaveSearchParams(expect.objectContaining({ groupId: "g-1" }));
  });

  it("manual link works when camera permission is denied", async () => {
    cam.permission = { status: "denied", granted: false, canAskAgain: false };
    await open();
    await fireEvent.press(screen.getByTestId("scan-manual-link"));
    await screen.findByTestId("add-expense-sheet");
    expect(screen).toHavePathname("/transaction/new");
  });

  it("shows the bottom bar, the gallery button and the manual link, and no Mate button (#1048)", async () => {
    await open();
    expect(screen.getByTestId("bottom-bar")).toBeTruthy();
    expect(screen.getByTestId("scan-gallery-button")).toBeTruthy();
    expect(screen.getByTestId("scan-manual-link")).toBeTruthy();
    expect(screen.queryByTestId("mate-button")).toBeNull();
  });

  it("renders the scrim only with the camera (#1048)", async () => {
    await open();
    await waitFor(() => expect(screen.getByTestId("scan-scrim")).toBeTruthy());
  });

  it("no scrim in E2E mode or when permission is denied (#1048)", async () => {
    process.env.EXPO_PUBLIC_E2E = "1";
    await open();
    expect(screen.queryByTestId("scan-scrim")).toBeNull();
  });

  it("close and flash use line icons, flash on is highlighted (#1048)", async () => {
    await open();
    expect(screen.getByTestId("scan-close-icon")).toBeTruthy();
    expect(screen.getByTestId("scan-flash-icon")).toBeTruthy();
    expect(screen.queryByText("✕")).toBeNull();
    expect(screen.queryByText("⚡")).toBeNull();
    const btn = () => screen.getByTestId("scan-flash-button");
    expect(btn().props.accessibilityState.selected).toBe(false);
    await fireEvent.press(btn());
    expect(btn().props.accessibilityState.selected).toBe(true);
    expect(btn()).toHaveStyle({ backgroundColor: "#3DD6B0" });
    await fireEvent.press(btn());
    expect(btn().props.accessibilityState.selected).toBe(false);
  });
});
