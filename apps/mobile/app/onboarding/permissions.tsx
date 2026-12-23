import { useRouter } from "expo-router";

import { PermissionsStep } from "@/components/onboarding/PermissionsStep";

/** Step 3/4 of onboarding. */
export default function OnboardingPermissionsScreen() {
  const router = useRouter();
  return (
    <PermissionsStep
      onNext={() => router.push("/onboarding/account")}
      onSkip={() => router.push("/onboarding/account")}
    />
  );
}
