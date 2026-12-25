import { renderRouter, screen, waitFor } from "expo-router/testing-library";
import { StyleSheet, Text } from "react-native";
import * as SplashScreen from "expo-splash-screen";

import { db } from "@/db/client";
import {
  createCategoryRepository,
  createHandOffRepository,
  createPreferencesRepository,
  createTransactionRepository,
} from "@/db/repositories";
import type { AnyDb } from "@/db/seed";
import { setAppLockAuth } from "@/lib/appLock/auth";
import { useAppLock } from "@/stores/appLock";
import { usePendingHandOff } from "@/stores/pendingHandOff";
import { resetLeftoverSweepForTests } from "@/lib/qrImage";
import { SPLASH_Z } from "@/components/splash/AnimatedSplash";
import { DEFAULT_FEATURES, useFeatures } from "@/api/features";

jest.mock("@/db/client", () => {
  const { openTestDb } = jest.requireActual("@/db/testing/testDb");
  return { db: openTestDb().db };
});

const mockMedia = {
  deleteAssets: jest.fn(async (_ids: string[]) => true),
  getPermission: jest.fn(async () => ({ platform: "android", access: "read-write" })),
};
jest.mock("@/lib/qrImage/mediaLibrary", () => ({
  ...jest.requireActual("@/lib/qrImage/mediaLibrary"),
  getQrMediaLibrary: () => mockMedia,
}));

jest.mock("@expo-google-fonts/inter", () => ({
  useFonts: () => [true, null],
}));

function MockProbe() {
  const features = useFeatures();
  return <Text testID="features-probe">{JSON.stringify(features)}</Text>;
}

// Replace only the DB provider; the real root layout (QueryProvider + Stack) still renders.
jest.mock("@/db/DatabaseProvider", () => {
  const { View } = jest.requireActual("react-native");
  return {
    DatabaseProvider: ({ children }: { children: React.ReactNode }) => (
      <View>
        <MockProbe />
        {children}
      </View>
    ),
  };
});

const originalFetch = global.fetch;
const originalUrl = process.env.EXPO_PUBLIC_API_URL;

afterEach(() => {
  global.fetch = originalFetch;
  if (originalUrl === undefined) delete process.env.EXPO_PUBLIC_API_URL;
  else process.env.EXPO_PUBLIC_API_URL = originalUrl;
});

describe("root layout native splash", () => {
  const originalE2E = process.env.EXPO_PUBLIC_E2E;
  afterEach(() => {
    if (originalE2E === undefined) delete process.env.EXPO_PUBLIC_E2E;
    else process.env.EXPO_PUBLIC_E2E = originalE2E;
  });

  it("#1045: fades the native splash out, with the options set before it is hidden", async () => {
    delete process.env.EXPO_PUBLIC_E2E;
    global.fetch = jest.fn(async () => {
      throw new Error("offline");
    }) as unknown as typeof fetch;
    (SplashScreen.hideAsync as jest.Mock).mockClear();
    await renderRouter("./app", { initialUrl: "/" });
    await waitFor(() => expect(SplashScreen.hideAsync).toHaveBeenCalled(), { timeout: 3000 });
    const setOptions = SplashScreen.setOptions as jest.Mock;
    expect(setOptions).toHaveBeenCalledWith({ fade: true, duration: 200 });
    expect(setOptions.mock.invocationCallOrder[0]).toBeLessThan(
      (SplashScreen.hideAsync as jest.Mock).mock.invocationCallOrder[0],
    );
  });

  it("hides the native splash in E2E mode, where the animated overlay is skipped", async () => {
    process.env.EXPO_PUBLIC_E2E = "1";
    global.fetch = jest.fn(async () => {
      throw new Error("offline");
    }) as unknown as typeof fetch;
    (SplashScreen.hideAsync as jest.Mock).mockClear();
    await renderRouter("./app", { initialUrl: "/" });
    await waitFor(() => expect(SplashScreen.hideAsync).toHaveBeenCalled());
  });

  it("hides the native splash once the animated overlay is done (also with reduce motion)", async () => {
    delete process.env.EXPO_PUBLIC_E2E;
    global.fetch = jest.fn(async () => {
      throw new Error("offline");
    }) as unknown as typeof fetch;
    (SplashScreen.hideAsync as jest.Mock).mockClear();
    await renderRouter("./app", { initialUrl: "/" });
    await waitFor(() => expect(SplashScreen.hideAsync).toHaveBeenCalled(), { timeout: 3000 });
  });
});

describe("root layout splash overlay", () => {
  const originalE2E = process.env.EXPO_PUBLIC_E2E;
  afterEach(() => {
    if (originalE2E === undefined) delete process.env.EXPO_PUBLIC_E2E;
    else process.env.EXPO_PUBLIC_E2E = originalE2E;
  });

  it("AC4: the splash is drawn above the bottom bar and the Mate button", async () => {
    delete process.env.EXPO_PUBLIC_E2E;
    global.fetch = jest.fn(async () => {
      throw new Error("offline");
    }) as unknown as typeof fetch;
    await renderRouter("./app", { initialUrl: "/" });
    const splash = await screen.findByTestId("animated-splash");
    const splashStyle = StyleSheet.flatten(splash.props.style);
    expect(splash.props.pointerEvents).not.toBe("none");
    let maxZ = 0;
    let maxElevation = 0;
    for (const id of ["bottom-bar", "bottom-bar-plus", "mate-button"]) {
      const node = await screen.findByTestId(id);
      const style = StyleSheet.flatten(node.props.style) ?? {};
      maxZ = Math.max(maxZ, style.zIndex ?? 0);
      maxElevation = Math.max(maxElevation, style.elevation ?? 0);
      expect(splashStyle.zIndex).toBeGreaterThan(style.zIndex ?? 0);
      expect(splashStyle.elevation).toBeGreaterThan(style.elevation ?? 0);
    }
    expect(maxZ + maxElevation).toBeGreaterThan(0);
    expect(SPLASH_Z).toBeGreaterThan(8);
  });
});

describe("root layout", () => {
  it("AC4: renders the app and serves default features when /me/features rejects", async () => {
    process.env.EXPO_PUBLIC_API_URL = "https://api.test";
    const fetchMock = jest.fn(async () => {
      throw new Error("offline");
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    await renderRouter("./app", { initialUrl: "/" });

    expect(screen.getByTestId("screen-overview")).toBeTruthy();
    expect(JSON.parse(screen.getByTestId("features-probe").props.children)).toEqual(DEFAULT_FEATURES);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(JSON.parse(screen.getByTestId("features-probe").props.children)).toEqual(DEFAULT_FEATURES);
    expect(screen.getByTestId("screen-overview")).toBeTruthy();
  });

  it("AC4: app lock covers the app, then reveals it with navigation intact", async () => {
    global.fetch = jest.fn(async () => {
      throw new Error("offline");
    }) as unknown as typeof fetch;
    await createPreferencesRepository(db as unknown as AnyDb).setAppLockEnabled(true);
    useAppLock.setState({ status: "loading", prompting: false, enabled: false });
    usePendingHandOff.getState().set({ txId: "t1", amount: 50000, label: "Phở" });
    let resolve!: (v: { ok: true }) => void;
    setAppLockAuth({ isLockAvailable: async () => true, authenticate: () => new Promise((r) => (resolve = r)) });
    try {
      await renderRouter("./app", { initialUrl: "/" });
      await waitFor(() => expect(screen.getByTestId("app-lock-screen")).toBeTruthy());
      resolve({ ok: true });
      await waitFor(() => expect(screen.queryByTestId("app-lock-screen")).toBeNull());
      expect(screen.getByTestId("screen-overview")).toBeTruthy();
    } finally {
      setAppLockAuth(null);
      usePendingHandOff.getState().clear();
      await createPreferencesRepository(db as unknown as AnyDb).setAppLockEnabled(false);
    }
  });

  it("sweeps a 25 h old QR image once at start without blocking the UI, even if media fails", async () => {
    global.fetch = jest.fn(async () => {
      throw new Error("offline");
    }) as unknown as typeof fetch;
    jest.spyOn(console, "warn").mockImplementation(() => {});
    const adb = db as unknown as AnyDb;
    const cat = (await createCategoryRepository(adb).listByKind("expense"))[0];
    const tx = await createTransactionRepository(adb).create({
      type: "expense",
      amount: 1000,
      category_id: cat.id,
      note: "x",
      occurred_at: new Date().toISOString(),
      source: "qr",
    });
    const handOffs = createHandOffRepository(adb);
    const h = await handOffs.create({
      transaction_id: tx.id,
      app_id: "tpb",
      method: "gallery",
      started_at: new Date(Date.now() - 25 * 3600_000),
    });
    await handOffs.setQrAsset(h.id, "asset-25h");
    resetLeftoverSweepForTests();
    mockMedia.deleteAssets.mockClear();
    mockMedia.deleteAssets.mockRejectedValueOnce(new Error("denied"));

    await renderRouter("./app", { initialUrl: "/" });

    expect(screen.getByTestId("screen-overview")).toBeTruthy();
    await waitFor(() => expect(mockMedia.deleteAssets).toHaveBeenCalledTimes(1));
    expect(mockMedia.deleteAssets).toHaveBeenCalledWith(["asset-25h"]);
    expect(screen.getByTestId("screen-overview")).toBeTruthy();
  });
});
