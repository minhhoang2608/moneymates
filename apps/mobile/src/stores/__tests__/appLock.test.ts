import type { AuthResult } from "@/lib/appLock/auth";
import { useAppLock } from "../appLock";

beforeEach(() => useAppLock.setState({ status: "loading", prompting: false, enabled: false, pendingRetry: false }));

describe("appLock store", () => {
  it("init unlocked when disabled, locked when enabled", () => {
    useAppLock.getState().init(false);
    expect(useAppLock.getState().status).toBe("unlocked");
    useAppLock.getState().init(true);
    expect(useAppLock.getState().status).toBe("locked");
  });

  it("lock is a no-op when disabled", () => {
    useAppLock.getState().init(false);
    useAppLock.getState().lock();
    expect(useAppLock.getState().status).toBe("unlocked");
  });

  it("unlockAttempt unlocks on success, stays locked on failure or throw", async () => {
    useAppLock.getState().init(true);
    await useAppLock.getState().unlockAttempt(async () => ({ ok: false, reason: "failed" }) as const);
    expect(useAppLock.getState()).toMatchObject({ status: "locked", prompting: false });
    await useAppLock.getState().unlockAttempt(async () => {
      throw new Error("x");
    });
    expect(useAppLock.getState().status).toBe("locked");
    await useAppLock.getState().unlockAttempt(async () => ({ ok: true }) as const);
    expect(useAppLock.getState().status).toBe("unlocked");
  });

  it("arms one retry only for automatic not_ready attempts", async () => {
    useAppLock.getState().init(true);
    const notReady = async (): Promise<AuthResult> => ({ ok: false, reason: "not_ready" });
    await useAppLock.getState().unlockAttempt(notReady);
    expect(useAppLock.getState().pendingRetry).toBe(false);
    await useAppLock.getState().unlockAttempt(async () => ({ ok: false, reason: "user_cancel" }), true);
    expect(useAppLock.getState().pendingRetry).toBe(false);
    await useAppLock.getState().unlockAttempt(notReady, true);
    expect(useAppLock.getState().pendingRetry).toBe(true);
    expect(useAppLock.getState().takeRetry()).toBe(true);
    expect(useAppLock.getState().takeRetry()).toBe(false);
    await useAppLock.getState().unlockAttempt(notReady, true);
    await useAppLock.getState().unlockAttempt(async () => ({ ok: true }), true);
    expect(useAppLock.getState()).toMatchObject({ status: "unlocked", pendingRetry: false });
  });

  it("does not prompt twice while prompting", async () => {
    useAppLock.getState().init(true);
    let resolve!: (v: AuthResult) => void;
    const auth = jest.fn(() => new Promise<AuthResult>((r) => (resolve = r)));
    const first = useAppLock.getState().unlockAttempt(auth);
    expect(await useAppLock.getState().unlockAttempt(auth)).toBeNull();
    expect(auth).toHaveBeenCalledTimes(1);
    resolve({ ok: true });
    await first;
    expect(useAppLock.getState().status).toBe("unlocked");
  });

  it("setEnabled(true) does not lock; setEnabled(false) unlocks", () => {
    useAppLock.getState().init(false);
    useAppLock.getState().setEnabled(true);
    expect(useAppLock.getState().status).toBe("unlocked");
    useAppLock.getState().lock();
    useAppLock.getState().setEnabled(false);
    expect(useAppLock.getState().status).toBe("unlocked");
  });
});
