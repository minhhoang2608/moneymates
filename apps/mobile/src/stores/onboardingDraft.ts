import { create } from "zustand";

import type { Bank } from "@/lib/vietqr/banks";

export type OnboardingAccountDraft = { bank: Bank | null; accountNo: string; holder: string };

type State = {
  /** Step 2: selected app ids. `null` until the user or the detection picks something. */
  apps: string[] | null;
  /** Step 4: the form. `null` until it is filled. */
  account: OnboardingAccountDraft | null;
  updateApps: (update: (current: string[]) => string[]) => void;
  updateAccount: (patch: Partial<OnboardingAccountDraft>) => void;
  reset: () => void;
};

export const EMPTY_ACCOUNT: OnboardingAccountDraft = { bank: null, accountNo: "", holder: "" };

/**
 * What was entered on steps 2 and 4. "Quay lại" unmounts a step, so its input lives here (in memory only) until
 * step 1 opens again.
 */
export const useOnboardingDraft = create<State>((set) => ({
  apps: null,
  account: null,
  updateApps: (update) => set((s) => ({ apps: update(s.apps ?? []) })),
  updateAccount: (patch) => set((s) => ({ account: { ...EMPTY_ACCOUNT, ...s.account, ...patch } })),
  reset: () => set({ apps: null, account: null }),
}));
