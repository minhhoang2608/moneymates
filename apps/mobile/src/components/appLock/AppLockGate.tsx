import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { AppState, StyleSheet, View } from "react-native";

import { useRepositories } from "@/db/RepositoriesProvider";
import { getAppLockAuth } from "@/lib/appLock/auth";
import { useAppLock } from "@/stores/appLock";
import { LockScreen } from "./LockScreen";

const RETRY_FALLBACK_MS = 300;

/**
 * Keeps the children mounted at all times (navigation state survives) and covers them with an opaque lock
 * screen while locked. Fails closed: the overlay shows until the preference has loaded.
 */
export function AppLockGate({ children }: { children: ReactNode }) {
  const { preferences } = useRepositories();
  const status = useAppLock((s) => s.status);
  const wasBackground = useRef(false);

  const [covered, setCovered] = useState(false);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  /** Manual attempt (Mở khoá button): always prompts, never arms a retry. */
  const attempt = useCallback(async () => {
    await useAppLock.getState().unlockAttempt(() => getAppLockAuth().authenticate());
  }, []);

  const clearRetryTimer = useCallback(() => {
    if (retryTimer.current) clearTimeout(retryTimer.current);
    retryTimer.current = null;
  }, []);

  /** Fires the single armed retry. Focus and the timer race; whichever comes first consumes it. */
  const runRetry = useCallback(() => {
    clearRetryTimer();
    if (useAppLock.getState().takeRetry()) void attempt();
  }, [attempt, clearRetryTimer]);

  /** Cold start / return: one automatic attempt; if the window was not ready, retry once on focus or timer. */
  const autoAttempt = useCallback(async () => {
    const r = await useAppLock.getState().unlockAttempt(() => getAppLockAuth().authenticate(), true);
    if (r && !r.ok && r.reason === "not_ready" && useAppLock.getState().pendingRetry) {
      clearRetryTimer();
      retryTimer.current = setTimeout(runRetry, RETRY_FALLBACK_MS);
    }
  }, [clearRetryTimer, runRetry]);

  useEffect(() => clearRetryTimer, [clearRetryTimer]);

  useEffect(() => {
    let cancelled = false;
    preferences
      .getAppLockEnabled()
      .catch(() => true)
      .then((enabled) => {
        if (cancelled) return;
        useAppLock.getState().init(enabled);
        if (enabled) void autoAttempt();
      });
    return () => {
      cancelled = true;
    };
  }, [preferences, autoAttempt]);

  useEffect(() => {
    const change = AppState.addEventListener("change", (next) => {
      const s = useAppLock.getState();
      if (next === "inactive") {
        if (s.enabled) setCovered(true);
        return;
      }
      if (next === "active") setCovered(false);
      if (s.prompting) return;
      if (next === "background") {
        wasBackground.current = true;
        // Lock now so the overlay is already up when the app comes back.
        s.lock();
      } else if (next === "active" && wasBackground.current) {
        wasBackground.current = false;
        if (s.enabled) {
          s.lock();
          void autoAttempt();
        }
      }
    });
    const focus = AppState.addEventListener("focus", () => {
      setCovered(false);
      runRetry();
    });
    const blur = AppState.addEventListener("blur", () => {
      if (useAppLock.getState().enabled) setCovered(true);
    });
    return () => {
      change.remove();
      focus.remove();
      blur.remove();
    };
  }, [autoAttempt, runRetry]);

  const unlocked = status === "unlocked" && !covered;
  return (
    <View style={styles.fill}>
      <View
        style={[styles.fill, !unlocked && styles.hidden]}
        accessibilityElementsHidden={!unlocked}
        importantForAccessibility={unlocked ? "auto" : "no-hide-descendants"}
      >
        {children}
      </View>
      {!unlocked ? <LockScreen onRetry={attempt} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  hidden: { opacity: 0 },
});
