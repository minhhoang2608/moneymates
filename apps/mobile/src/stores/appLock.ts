import { create } from "zustand";

import type { AuthResult } from "@/lib/appLock/auth";

export type AppLockStatus = "loading" | "unlocked" | "locked";

type State = {
  status: AppLockStatus;
  prompting: boolean;
  enabled: boolean;
  /** Set when an automatic attempt failed because the window was not ready; consumed by one retry. */
  pendingRetry: boolean;
  init: (enabled: boolean) => void;
  lock: () => void;
  /** Runs one auth prompt; returns null (no-op) while another one is showing. `auto` attempts may arm one retry. */
  unlockAttempt: (authenticate: () => Promise<AuthResult>, auto?: boolean) => Promise<AuthResult | null>;
  /** Clears the armed retry and returns whether there was one. */
  takeRetry: () => boolean;
  setEnabled: (on: boolean) => void;
};

export const useAppLock = create<State>((set, get) => ({
  status: "loading",
  prompting: false,
  enabled: false,
  pendingRetry: false,
  init: (enabled) => set({ enabled, status: enabled ? "locked" : "unlocked" }),
  lock: () => set((s) => (s.enabled ? { status: "locked" } : s)),
  unlockAttempt: async (authenticate, auto = false) => {
    if (get().prompting) return null;
    set({ prompting: true });
    let result: AuthResult;
    try {
      result = await authenticate();
    } catch {
      result = { ok: false, reason: "not_ready" };
    }
    if (result.ok) set({ prompting: false, status: "unlocked", pendingRetry: false });
    else set({ prompting: false, pendingRetry: auto && result.reason === "not_ready" });
    return result;
  },
  takeRetry: () => {
    const had = get().pendingRetry;
    if (had) set({ pendingRetry: false });
    return had;
  },
  // Enabling does not lock immediately; disabling unlocks.
  setEnabled: (on) => set((s) => ({ enabled: on, status: on ? s.status : "unlocked" })),
}));
