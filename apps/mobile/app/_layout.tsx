import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  Inter_800ExtraBold,
  useFonts,
} from "@expo-google-fonts/inter";
import { Stack, usePathname } from "expo-router";
import { View } from "react-native";
import { setStatusBarStyle } from "expo-status-bar";
import * as SplashScreen from "expo-splash-screen";
import { useEffect, useState } from "react";

import { ThemeProvider, useTheme } from "@/theme/ThemeProvider";
import { statusBarStyleFor } from "@/theme/statusBar";

import { AnimatedSplash } from "@/components/splash/AnimatedSplash";
import { NATIVE_SPLASH_FADE_MS } from "@/components/splash/splashTiming";
import { BottomBarHost } from "@/components/BottomBarHost";
import { MateButtonHost } from "@/components/mate/MateButtonHost";
import { MateHost } from "@/components/mate/MateHost";
import { registerE2eMateFixtures } from "@/e2e/mateFixtures";
import { registerE2eParseTextFixtures } from "@/e2e/parseTextFixtures";
import { Toast } from "@/components/Toast";
import { AppLockGate } from "@/components/appLock/AppLockGate";
import { OnboardingGate } from "@/components/onboarding/OnboardingGate";
import { ReceiptShareHandler } from "@/components/receipt/ReceiptShareHandler";
import { HandOffReturnWatcher } from "@/components/payConfirm/HandOffReturnWatcher";
import { QueryProvider } from "@/api/QueryProvider";
import { DatabaseProvider } from "@/db/DatabaseProvider";
import { RepositoriesProvider } from "@/db/RepositoriesProvider";
import { clearBackupCache } from "@/lib/backup/fileIo";
import { useQrLeftoverSweep } from "@/lib/qrImage/useQrLeftoverSweep";
import { setCurrentPath } from "@/lib/receipt/currentPath";
import { stackScreenOptions, useReduceMotion } from "@/lib/motion";
import { isE2E } from "@/e2e/isE2E";
import { PerfSeedGate } from "@/e2e/PerfSeedGate";

void SplashScreen.preventAutoHideAsync().catch(() => {});
try {
  // Fade the native splash out over the animated overlay that is already drawn underneath.
  SplashScreen.setOptions({ fade: true, duration: NATIVE_SPLASH_FADE_MS });
} catch {
  // An older native module without setOptions: hide without a fade.
}
registerE2eMateFixtures();
registerE2eParseTextFixtures();

function StatusBarSync() {
  const pathname = usePathname();
  // A backup file left in the cache by a killed run is removed at the next start.
  useEffect(() => {
    clearBackupCache();
  }, []);
  const { scheme } = useTheme();
  useEffect(() => {
    setStatusBarStyle(statusBarStyleFor(pathname, scheme));
  }, [pathname, scheme]);
  return null;
}

function ThemedStack({ reduceMotion }: { reduceMotion: boolean }) {
  const { colors } = useTheme();
  return (
    <Stack
      screenOptions={{ ...stackScreenOptions(reduceMotion), contentStyle: { backgroundColor: colors.background } }}
    >
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="scan" options={{ animation: "slide_from_bottom" }} />
      <Stack.Screen name="pay-confirm" />
      <Stack.Screen name="bank-accounts" />
      <Stack.Screen name="categories" />
      <Stack.Screen name="settings" />
      <Stack.Screen name="backup" />
      <Stack.Screen name="onboarding/index" options={{ gestureEnabled: false }} />
      <Stack.Screen name="onboarding/apps" options={{ gestureEnabled: false }} />
      <Stack.Screen name="onboarding/permissions" options={{ gestureEnabled: false }} />
      <Stack.Screen name="onboarding/account" options={{ gestureEnabled: false }} />
      <Stack.Screen name="payment-apps" />
      <Stack.Screen name="stats" />
      <Stack.Screen name="group/[id]" />
      <Stack.Screen name="group/summary" />
      <Stack.Screen name="group/share-summary" />
      <Stack.Screen name="group/recap" />
      <Stack.Screen name="group/edit" />
      <Stack.Screen name="transaction/[id]" />
      <Stack.Screen name="transaction/new" options={{ presentation: "transparentModal", animation: "none" }} />
    </Stack>
  );
}

function QrLeftoverSweep() {
  useQrLeftoverSweep();
  return null;
}

export default function RootLayout() {
  const [loaded, error] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    Inter_800ExtraBold,
  });
  const reduceMotion = useReduceMotion();
  const [splashDone, setSplashDone] = useState(isE2E());
  const pathname = usePathname();
  useEffect(() => {
    setCurrentPath(pathname);
  }, [pathname]);
  const fontsReady = loaded || !!error;
  // Hide the native splash whenever no animated overlay is (or is still) covering it: E2E mode,
  // reduce motion and after the overlay finished. Never rely on the overlay's onLayout alone.
  useEffect(() => {
    if (fontsReady && splashDone) void SplashScreen.hideAsync().catch(() => {});
  }, [fontsReady, splashDone]);
  if (!fontsReady) return null;

  return (
    <QueryProvider>
      <DatabaseProvider>
        <PerfSeedGate>
          <RepositoriesProvider>
            <ThemeProvider>
              <StatusBarSync />
              <QrLeftoverSweep />
              <OnboardingGate />
              <AppLockGate>
                <View style={{ flex: 1 }}>
                  <ThemedStack reduceMotion={reduceMotion} />
                </View>
                <BottomBarHost />
                <MateButtonHost />
                <MateHost />
                <HandOffReturnWatcher />
                <Toast />
                <ReceiptShareHandler />
              </AppLockGate>
              {splashDone ? null : (
                <AnimatedSplash
                  onReady={() => void SplashScreen.hideAsync().catch(() => {})}
                  onDone={() => setSplashDone(true)}
                />
              )}
            </ThemeProvider>
          </RepositoriesProvider>
        </PerfSeedGate>
      </DatabaseProvider>
    </QueryProvider>
  );
}
