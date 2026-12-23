import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  Inter_800ExtraBold,
  useFonts,
} from "@expo-google-fonts/inter";
import { Stack, usePathname } from "expo-router";
import { setStatusBarStyle } from "expo-status-bar";
import * as SplashScreen from "expo-splash-screen";
import { useEffect, useState } from "react";

import { ThemeProvider, useTheme } from "@/theme/ThemeProvider";

import { AnimatedSplash } from "@/components/splash/AnimatedSplash";
import { Toast } from "@/components/Toast";
import { AppLockGate } from "@/components/appLock/AppLockGate";
import { OnboardingGate } from "@/components/onboarding/OnboardingGate";
import { ReceiptShareHandler } from "@/components/receipt/ReceiptShareHandler";
import { HandOffReturnWatcher } from "@/components/payConfirm/HandOffReturnWatcher";
import { QueryProvider } from "@/api/QueryProvider";
import { DatabaseProvider } from "@/db/DatabaseProvider";
import { RepositoriesProvider } from "@/db/RepositoriesProvider";
import { useQrLeftoverSweep } from "@/lib/qrImage/useQrLeftoverSweep";
import { setCurrentPath } from "@/lib/receipt/currentPath";
import { stackScreenOptions, useReduceMotion } from "@/lib/motion";
import { isE2E } from "@/e2e/isE2E";

void SplashScreen.preventAutoHideAsync().catch(() => {});

/** Screens with a dark background; every other screen is light. */
const DARK_SCREENS = ["/scan", "/bill"];

function StatusBarSync() {
  const pathname = usePathname();
  const { scheme } = useTheme();
  useEffect(() => {
    setStatusBarStyle(DARK_SCREENS.includes(pathname) || scheme === "dark" ? "light" : "dark");
  }, [pathname, scheme]);
  return null;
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
        <RepositoriesProvider>
          <ThemeProvider>
            <StatusBarSync />
            <QrLeftoverSweep />
            <OnboardingGate />
            <AppLockGate>
              <Stack screenOptions={stackScreenOptions(reduceMotion)}>
                <Stack.Screen name="(tabs)" />
                <Stack.Screen name="scan" options={{ presentation: "modal" }} />
                <Stack.Screen name="pay-confirm" />
                <Stack.Screen name="bank-accounts" />
                <Stack.Screen name="categories" />
                <Stack.Screen name="settings" />
                <Stack.Screen name="onboarding/index" options={{ gestureEnabled: false }} />
                <Stack.Screen name="onboarding/apps" options={{ gestureEnabled: false }} />
                <Stack.Screen name="onboarding/permissions" options={{ gestureEnabled: false }} />
                <Stack.Screen name="onboarding/account" options={{ gestureEnabled: false }} />
                <Stack.Screen name="payment-apps" />
                <Stack.Screen name="stats" />
                <Stack.Screen name="group/[id]" />
                <Stack.Screen name="group/summary" />
                <Stack.Screen name="group/edit" options={{ presentation: "modal" }} />
                <Stack.Screen name="transaction/[id]" />
                <Stack.Screen name="transaction/new" options={{ presentation: "modal" }} />
              </Stack>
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
      </DatabaseProvider>
    </QueryProvider>
  );
}
