import * as LA from "expo-local-authentication";

import { createE2eAppLockAuth, createLiveAppLockAuth } from "../auth";

const m = LA as unknown as Record<"hasHardwareAsync" | "isEnrolledAsync" | "authenticateAsync", jest.Mock>;

beforeEach(() => {
  m.hasHardwareAsync.mockReset().mockResolvedValue(true);
  m.isEnrolledAsync.mockReset().mockResolvedValue(true);
  m.authenticateAsync.mockReset().mockResolvedValue({ success: true });
});

describe("app lock auth", () => {
  it("available only with hardware and enrollment", async () => {
    const auth = createLiveAppLockAuth();
    expect(await auth.isLockAvailable()).toBe(true);
    m.isEnrolledAsync.mockResolvedValue(false);
    expect(await auth.isLockAvailable()).toBe(false);
    m.isEnrolledAsync.mockResolvedValue(true);
    m.hasHardwareAsync.mockResolvedValue(false);
    expect(await auth.isLockAvailable()).toBe(false);
  });

  it("allows device passcode fallback and maps success", async () => {
    expect(await createLiveAppLockAuth().authenticate()).toEqual({ ok: true });
    expect(m.authenticateAsync).toHaveBeenCalledWith(expect.objectContaining({ disableDeviceFallback: false }));
  });

  it.each([
    ["user_cancel", "user_cancel"],
    ["user_fallback", "user_cancel"],
    ["system_cancel", "not_ready"],
    ["app_cancel", "not_ready"],
    ["not_interactive", "not_ready"],
    ["unknown", "not_ready"],
    ["lockout", "failed"],
    ["not_enrolled", "failed"],
    ["authentication_failed", "failed"],
  ])("maps error %s to %s", async (error, reason) => {
    m.authenticateAsync.mockResolvedValue({ success: false, error });
    expect(await createLiveAppLockAuth().authenticate()).toEqual({ ok: false, reason });
  });

  it("maps thrown errors to not_ready", async () => {
    m.authenticateAsync.mockRejectedValue(new Error("boom"));
    expect(await createLiveAppLockAuth().authenticate()).toEqual({ ok: false, reason: "not_ready" });
  });

  it("E2E adapter resolves true without native calls", async () => {
    const auth = createE2eAppLockAuth();
    expect(await auth.authenticate()).toEqual({ ok: true });
    expect(await auth.isLockAvailable()).toBe(true);
    expect(m.authenticateAsync).not.toHaveBeenCalled();
  });
});
