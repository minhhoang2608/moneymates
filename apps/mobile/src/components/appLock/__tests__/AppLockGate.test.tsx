import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { useEffect, useState } from "react";
import { AppState, Pressable, Text, View, type AppStateStatus } from "react-native";

import { RepositoriesProvider } from "@/db/RepositoriesProvider";
import { createPreferencesRepository } from "@/db/repositories";
import type { AnyDb } from "@/db/seed";
import { openTestDb } from "@/db/testing/testDb";
import { setAppLockAuth, type AuthResult } from "@/lib/appLock/auth";
import { useAppLock } from "@/stores/appLock";
import { AppLockGate } from "../AppLockGate";

jest.mock("@/theme/ThemeProvider", () => ({ useTheme: () => require("@/theme/tokens").tokensFor("light") }));

let mounts = 0;
function Child() {
  const [n, setN] = useState(0);
  useEffect(() => {
    mounts += 1;
  }, []);
  return (
    <View testID="child">
      <Pressable testID="inc" onPress={() => setN(n + 1)}>
        <Text testID="count">{n}</Text>
      </Pressable>
    </View>
  );
}

const OK: AuthResult = { ok: true };
const CANCEL: AuthResult = { ok: false, reason: "user_cancel" };
const NOT_READY: AuthResult = { ok: false, reason: "not_ready" };
const FAILED: AuthResult = { ok: false, reason: "failed" };
const R = (b: boolean) => (b ? OK : FAILED);

const listeners: Record<string, (s?: AppStateStatus) => void> = {};
const emit = (s: AppStateStatus) => act(async () => listeners.change?.(s));
const emitEvent = (e: "focus" | "blur") => act(async () => listeners[e]?.());

async function setup(enabled: boolean, results: (boolean | AuthResult)[] = [true]) {
  const { db } = openTestDb();
  await createPreferencesRepository(db as unknown as AnyDb).setAppLockEnabled(enabled);
  const authenticate = jest.fn(async () => {
    const r = results.length > 1 ? results.shift()! : results[0];
    return typeof r === "boolean" ? R(r) : r;
  });
  setAppLockAuth({ isLockAvailable: async () => true, authenticate });
  await render(
    <RepositoriesProvider db={db as unknown as AnyDb}>
      <AppLockGate>
        <Child />
      </AppLockGate>
    </RepositoriesProvider>,
  );
  return authenticate;
}

beforeEach(() => {
  mounts = 0;
  for (const k of Object.keys(listeners)) delete listeners[k];
  useAppLock.setState({ status: "loading", prompting: false, enabled: false, pendingRetry: false });
  jest.spyOn(AppState, "addEventListener").mockImplementation(((t: string, cb: (s?: AppStateStatus) => void) => {
    listeners[t] = cb;
    return { remove: jest.fn() };
  }) as never);
});
afterEach(() => {
  setAppLockAuth(null);
  jest.restoreAllMocks();
});

describe("AppLockGate", () => {
  it("AC1: disabled -> no prompt, content visible, no lock screen", async () => {
    const authenticate = await setup(false);
    await waitFor(() => expect(screen.queryByTestId("app-lock-screen")).toBeNull());
    expect(screen.getByTestId("child")).toBeVisible();
    expect(authenticate).not.toHaveBeenCalled();
  });

  it("AC2: enabled -> locked, prompts once, unlocks on success", async () => {
    const authenticate = await setup(true);
    await waitFor(() => expect(screen.queryByTestId("app-lock-screen")).toBeNull());
    expect(authenticate).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("child")).toBeVisible();
  });

  it("AC2: failure keeps the lock screen; retry unlocks", async () => {
    const authenticate = await setup(true, [false, true]);
    await waitFor(() => expect(authenticate).toHaveBeenCalledTimes(1));
    expect(screen.getByTestId("app-lock-screen")).toBeTruthy();
    expect(screen.getByTestId("child", { includeHiddenElements: true })).not.toBeVisible();
    await fireEvent.press(screen.getByTestId("app-lock-retry"));
    await waitFor(() => expect(screen.queryByTestId("app-lock-screen")).toBeNull());
    expect(authenticate).toHaveBeenCalledTimes(2);
  });

  it("AC3: background -> active re-locks and prompts again", async () => {
    const authenticate = await setup(true);
    await waitFor(() => expect(screen.queryByTestId("app-lock-screen")).toBeNull());
    await emit("background");
    await emit("active");
    await waitFor(() => expect(authenticate).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByTestId("app-lock-screen")).toBeNull());
  });

  it("AC3: re-lock shows the lock screen when auth fails", async () => {
    const authenticate = await setup(true, [true, false]);
    await waitFor(() => expect(screen.queryByTestId("app-lock-screen")).toBeNull());
    await emit("background");
    await emit("active");
    await waitFor(() => expect(authenticate).toHaveBeenCalledTimes(2));
    expect(screen.getByTestId("app-lock-screen")).toBeTruthy();
  });

  it("AC4: children keep state and are never remounted across lock/unlock", async () => {
    await setup(true);
    await waitFor(() => expect(screen.queryByTestId("app-lock-screen")).toBeNull());
    await fireEvent.press(screen.getByTestId("inc"));
    expect(screen.getByTestId("count").props.children).toBe(1);
    await emit("background");
    await emit("active");
    await waitFor(() => expect(screen.queryByTestId("app-lock-screen")).toBeNull());
    expect(screen.getByTestId("count").props.children).toBe(1);
    expect(mounts).toBe(1);
  });

  it("AC5: inactive -> active (system prompt) does not re-lock or re-prompt", async () => {
    const authenticate = await setup(true);
    await waitFor(() => expect(screen.queryByTestId("app-lock-screen")).toBeNull());
    await emit("inactive");
    await emit("active");
    await emit("active");
    expect(authenticate).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("app-lock-screen")).toBeNull();
  });

  it("AC5: background/active while a prompt is showing does not prompt again", async () => {
    let resolve!: (v: AuthResult) => void;
    const { db } = openTestDb();
    await createPreferencesRepository(db as unknown as AnyDb).setAppLockEnabled(true);
    const authenticate = jest.fn(() => new Promise<AuthResult>((r) => (resolve = r)));
    setAppLockAuth({ isLockAvailable: async () => true, authenticate });
    await render(
      <RepositoriesProvider db={db as unknown as AnyDb}>
        <AppLockGate>
          <Child />
        </AppLockGate>
      </RepositoriesProvider>,
    );
    await waitFor(() => expect(authenticate).toHaveBeenCalledTimes(1));
    await emit("background");
    await emit("active");
    expect(authenticate).toHaveBeenCalledTimes(1);
    await act(async () => resolve(OK));
    await waitFor(() => expect(screen.queryByTestId("app-lock-screen")).toBeNull());
  });

  describe("auto prompt (#814)", () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());
    const advance = (ms: number) => act(async () => void jest.advanceTimersByTime(ms));

    it("cold start: window not ready -> retries once on focus", async () => {
      const authenticate = await setup(true, [NOT_READY, OK]);
      await waitFor(() => expect(authenticate).toHaveBeenCalledTimes(1));
      await emitEvent("focus");
      await waitFor(() => expect(authenticate).toHaveBeenCalledTimes(2));
      await waitFor(() => expect(screen.queryByTestId("app-lock-screen")).toBeNull());
    });

    it("return: not ready and no focus event -> timer fallback retries", async () => {
      const authenticate = await setup(true, [OK, NOT_READY, OK]);
      await waitFor(() => expect(screen.queryByTestId("app-lock-screen")).toBeNull());
      await emit("background");
      await emit("active");
      await waitFor(() => expect(authenticate).toHaveBeenCalledTimes(2));
      expect(authenticate).toHaveBeenCalledTimes(2);
      await advance(400);
      expect(authenticate).toHaveBeenCalledTimes(3);
      await waitFor(() => expect(screen.queryByTestId("app-lock-screen")).toBeNull());
    });

    it("user cancel: no automatic reopen; Mở khoá still prompts", async () => {
      const authenticate = await setup(true, [CANCEL, OK]);
      await waitFor(() => expect(authenticate).toHaveBeenCalledTimes(1));
      await emitEvent("focus");
      await advance(1000);
      expect(authenticate).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId("app-lock-screen")).toBeTruthy();
      await fireEvent.press(screen.getByTestId("app-lock-retry"));
      await waitFor(() => expect(authenticate).toHaveBeenCalledTimes(2));
      await waitFor(() => expect(screen.queryByTestId("app-lock-screen")).toBeNull());
    });

    it("not ready twice -> only one retry, then waits for Mở khoá", async () => {
      const authenticate = await setup(true, [NOT_READY]);
      await waitFor(() => expect(authenticate).toHaveBeenCalledTimes(1));
      await emitEvent("focus");
      await waitFor(() => expect(authenticate).toHaveBeenCalledTimes(2));
      await emitEvent("focus");
      await advance(1000);
      expect(authenticate).toHaveBeenCalledTimes(2);
      expect(screen.getByTestId("app-lock-screen")).toBeTruthy();
    });

    it("focus and timer both fire -> a single retry", async () => {
      const authenticate = await setup(true, [NOT_READY, FAILED]);
      await waitFor(() => expect(authenticate).toHaveBeenCalledTimes(1));
      await emitEvent("focus");
      await advance(1000);
      expect(authenticate).toHaveBeenCalledTimes(2);
    });

    it("focus/active during an open prompt do not add a call", async () => {
      let resolve!: (v: AuthResult) => void;
      const { db } = openTestDb();
      await createPreferencesRepository(db as unknown as AnyDb).setAppLockEnabled(true);
      const authenticate = jest.fn(() => new Promise<AuthResult>((r) => (resolve = r)));
      setAppLockAuth({ isLockAvailable: async () => true, authenticate });
      await render(
        <RepositoriesProvider db={db as unknown as AnyDb}>
          <AppLockGate>
            <Child />
          </AppLockGate>
        </RepositoriesProvider>,
      );
      await waitFor(() => expect(authenticate).toHaveBeenCalledTimes(1));
      await emitEvent("focus");
      await emit("active");
      await advance(1000);
      expect(authenticate).toHaveBeenCalledTimes(1);
      await act(async () => resolve(OK));
    });

    it("returning from a bank app / picker (background -> active once) prompts exactly once", async () => {
      const authenticate = await setup(true, [OK, FAILED]);
      await waitFor(() => expect(screen.queryByTestId("app-lock-screen")).toBeNull());
      await emit("inactive");
      await emit("background");
      await emit("active");
      await emit("active");
      await emitEvent("focus");
      await advance(1000);
      expect(authenticate).toHaveBeenCalledTimes(2);
    });

    it("locks on background, before the app becomes active again", async () => {
      await setup(true);
      await waitFor(() => expect(screen.queryByTestId("app-lock-screen")).toBeNull());
      await emit("background");
      expect(screen.getByTestId("app-lock-screen")).toBeTruthy();
      expect(screen.getByTestId("child", { includeHiddenElements: true })).not.toBeVisible();
    });

    it("privacy cover on inactive/blur while unlocked; removed on active/focus without prompting", async () => {
      const authenticate = await setup(true);
      await waitFor(() => expect(screen.queryByTestId("app-lock-screen")).toBeNull());
      await emit("inactive");
      expect(screen.getByTestId("app-lock-screen")).toBeTruthy();
      await emit("active");
      expect(screen.queryByTestId("app-lock-screen")).toBeNull();
      await emitEvent("blur");
      expect(screen.getByTestId("app-lock-screen")).toBeTruthy();
      await emitEvent("focus");
      expect(screen.queryByTestId("app-lock-screen")).toBeNull();
      expect(authenticate).toHaveBeenCalledTimes(1);
    });
  });
});
