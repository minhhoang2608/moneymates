import { useRouter } from "expo-router";

import { PermissionsStep } from "@/components/onboarding/PermissionsStep";
import { useOnboardingBack } from "@/hooks/useOnboardingBack";

/** Step 3/4 of onboarding. */
export default function OnboardingPermissionsScreen() {
  const router = useRouter();
  const back = useOnboardingBack("/onboarding/apps");
  return (
    <PermissionsStep
      onNext={() => router.push("/onboarding/account")}
      onSkip={() => router.push("/onboarding/account")}
      onBack={back}
    />
  );
}
