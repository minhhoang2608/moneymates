import { useRouter, type Href } from "expo-router";
import { useCallback } from "react";

/** "Quay lại" of an onboarding step: the previous step, also when this step was opened directly. */
export function useOnboardingBack(previous: Href) {
  const router = useRouter();
  return useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace(previous);
  }, [previous, router]);
}
