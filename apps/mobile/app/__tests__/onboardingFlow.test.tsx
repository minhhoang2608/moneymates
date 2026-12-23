import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { fireEvent, renderRouter, screen, waitFor } from "expo-router/testing-library";

import { pickAvatar } from "@/components/AvatarPicker";
import { createProfileRepository } from "@/db/repositories";
import type { AnyDb } from "@/db/seed";
import { openTestDb } from "@/db/testing/testDb";
import { queryClient } from "@/api/QueryProvider";
import { resetOnboardingOverrideForTests, setLaunchUrlReader } from "@/e2e/onboardingOverride";
import { setPermissionAdapter } from "@/lib/permissions";
import { useOnboardingDraft } from "@/stores/onboardingDraft";

// The gate is mocked away globally in jest.setup.js: these tests exercise the real one.
jest.unmock("@/components/onboarding/OnboardingGate");
jest.mock("@expo-google-fonts/inter", () => ({ useFonts: () => [true, null] }));
jest.mock("@/db/DatabaseProvider", () => ({
  DatabaseProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@/components/AvatarPicker", () => ({ pickAvatar: jest.fn() }));
jest.mock("@/db/client", () => {
  const db = new Proxy({}, { get: (_t, key) => (global.__ONB_TEST_DB__ as never)[key] });
  return { db };
});

declare global {
  var __ONB_TEST_DB__: object;
}

let mockLaunchUrl: string | null = null;
const pick = pickAvatar as jest.Mock;
let file: string;

function repo() {
  return createProfileRepository(openTestDb(file).db as unknown as AnyDb);
}

async function freshFile(opts: { completed?: boolean; name?: string } = {}) {
  file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "mm-onb-")), "test.db");
  global.__ONB_TEST_DB__ = openTestDb(file).db;
  if (opts.name) await repo().setDisplayName(opts.name);
  if (opts.completed) await repo().markOnboardingCompleted();
}

beforeEach(() => {
  pick.mockReset();
  queryClient.clear();
  mockLaunchUrl = null;
  useOnboardingDraft.getState().reset();
  setLaunchUrlReader(async () => mockLaunchUrl);
  resetOnboardingOverrideForTests();
  setPermissionAdapter({
    get: async () => ({ status: "undetermined" }),
    request: async () => ({ status: "granted" }),
    openSettings: async () => undefined,
  });
});
afterEach(() => {
  setPermissionAdapter(null);
  delete process.env.EXPO_PUBLIC_E2E;
});

describe("first-launch gate", () => {
  it("opens step 1 on a fresh install", async () => {
    await freshFile();
    await renderRouter("./app", { initialUrl: "/" });
    expect(await screen.findByText("Bước 1/4")).toBeTruthy();
    expect(screen.getByText("Chào bạn! Bạn tên gì?")).toBeTruthy();
    expect(screen.getByText("Để sau")).toBeTruthy();
    expect(screen.queryByTestId("screen-overview")).toBeNull();
    // Onboarding covers the whole app: no tab bar.
    expect(screen.queryByTestId("bottom-tab-home")).toBeNull();
  });

  it("opens Tổng quan once completed", async () => {
    await freshFile({ completed: true });
    await renderRouter("./app", { initialUrl: "/" });
    expect(await screen.findByTestId("screen-overview")).toBeTruthy();
    expect(screen.queryByText("Bước 1/4")).toBeNull();
  });

  it("is skipped in E2E mode", async () => {
    process.env.EXPO_PUBLIC_E2E = "1";
    await freshFile();
    await renderRouter("./app", { initialUrl: "/" });
    expect(await screen.findByTestId("screen-overview")).toBeTruthy();
  });

  it("E2E launch override shows step 1", async () => {
    process.env.EXPO_PUBLIC_E2E = "1";
    mockLaunchUrl = "moneymates:///onboarding?e2e_onboarding=1";
    await freshFile();
    await renderRouter("./app", { initialUrl: "/" });
    expect(await screen.findByText("Bước 1/4")).toBeTruthy();
  });
});

describe("step 1 Hồ sơ", () => {
  async function renderStep1(opts: { completed?: boolean; name?: string } = {}) {
    await freshFile(opts);
    await renderRouter("./app", { initialUrl: "/onboarding" });
    await screen.findByText("Chào bạn! Bạn tên gì?");
  }

  it("saves the name and goes to step 2 without an avatar", async () => {
    await renderStep1();
    await fireEvent.changeText(screen.getByTestId("onb-name-input"), "Hoàng");
    await fireEvent.press(screen.getByTestId("onb-next"));
    expect(await screen.findByText("Bước 2/4")).toBeTruthy();
    const p = await repo().getProfile();
    expect(p.display_name).toBe("Hoàng");
    expect(p.avatar_uri).toBeNull();
  });

  it("saves a picked avatar", async () => {
    await renderStep1();
    pick.mockResolvedValue("file:///a.jpg");
    await fireEvent.press(screen.getByTestId("onb-avatar"));
    await waitFor(() => expect(screen.getByTestId("onb-avatar-image")).toBeTruthy());
    await fireEvent.changeText(screen.getByTestId("onb-name-input"), "Hoàng");
    await fireEvent.press(screen.getByTestId("onb-next"));
    await screen.findByText("Bước 2/4");
    expect((await repo().getProfile()).avatar_uri).toBe("file:///a.jpg");
  });

  it("rejects an empty name", async () => {
    await renderStep1();
    await fireEvent.changeText(screen.getByTestId("onb-name-input"), "  ");
    await fireEvent.press(screen.getByTestId("onb-next"));
    expect(await screen.findByTestId("onb-name-error")).toBeTruthy();
    expect(screen.getByText("Bước 1/4")).toBeTruthy();
  });

  it("prefills the existing name", async () => {
    await renderStep1({ name: "Hoàng" });
    await waitFor(() => expect(screen.getByTestId("onb-name-input").props.value).toBe("Hoàng"));
  });

  it("Để sau goes to step 2 without saving the name", async () => {
    await renderStep1({ name: "Hoàng" });
    await fireEvent.changeText(screen.getByTestId("onb-name-input"), "Khác");
    await fireEvent.press(screen.getByTestId("onb-skip"));
    expect(await screen.findByText("Bước 2/4")).toBeTruthy();
    expect((await repo().getProfile()).display_name).toBe("Hoàng");
  });
});

describe("skipping steps", () => {
  it("walks 1 → 2 → 3 → 4 → Home with Để sau, saving nothing", async () => {
    await freshFile({ name: "Hoàng" });
    await renderRouter("./app", { initialUrl: "/" });
    await screen.findByText("Bước 1/4");
    await fireEvent.press(screen.getByTestId("onb-skip"));
    await screen.findByText("Bước 2/4");
    await fireEvent.press(screen.getByTestId("onb-skip"));
    await screen.findByTestId("onboarding-permissions");
    await fireEvent.press(screen.getByTestId("perm-skip"));
    await screen.findByText("Bước 4/4");
    expect(await repo().getOnboardingCompletedAt()).toBeNull();
    await fireEvent.press(screen.getByTestId("onb-skip"));
    expect(await screen.findByTestId("screen-overview")).toBeTruthy();
    expect(await repo().getOnboardingCompletedAt()).not.toBeNull();
    expect((await repo().getProfile()).display_name).toBe("Hoàng");
  });

  it("is not shown on the next launch after every step was skipped", async () => {
    await freshFile();
    const first = await renderRouter("./app", { initialUrl: "/onboarding/account" });
    await fireEvent.press(await screen.findByTestId("onb-skip"));
    await screen.findByTestId("screen-overview");
    await first.unmount();
    queryClient.clear();
    await renderRouter("./app", { initialUrl: "/" });
    expect(await screen.findByTestId("screen-overview")).toBeTruthy();
    expect(screen.queryByText("Bước 1/4")).toBeNull();
  });
});

describe("Quay lại", () => {
  const checked = (id: string) => screen.getByTestId(`payment-app-check-${id}`).props.accessibilityState.checked;

  it("step 1 has none", async () => {
    await freshFile();
    await renderRouter("./app", { initialUrl: "/onboarding" });
    await screen.findByText("Bước 1/4");
    expect(screen.queryByLabelText("Quay lại")).toBeNull();
  });

  it("walks 4 → 3 → 2 → 1 and keeps what was entered on every step", async () => {
    await freshFile();
    await renderRouter("./app", { initialUrl: "/onboarding" });
    await fireEvent.changeText(await screen.findByTestId("onb-name-input"), "Hoàng");
    await fireEvent.press(screen.getByTestId("onb-next"));
    await screen.findByText("Bước 2/4");
    // The mocked phone has MB installed, so it starts ticked: untick it and tick BIDV.
    await waitFor(() => expect(checked("mb")).toBe(true));
    await fireEvent.press(screen.getByTestId("payment-app-check-mb"));
    await fireEvent.press(screen.getByTestId("payment-app-check-bidv"));
    await fireEvent.press(screen.getByTestId("onb-next"));
    await screen.findByText("Bước 3/4");
    await fireEvent.press(screen.getByTestId("perm-next"));
    await screen.findByText("Bước 4/4");
    await fireEvent.press(screen.getByTestId("onb-account-bank"));
    await fireEvent.press(await screen.findByTestId("bank-option-TPB"));
    await fireEvent.changeText(screen.getByTestId("onb-account-no"), "0123456789");
    await fireEvent.changeText(screen.getByTestId("onb-account-holder"), "HOANG");

    await fireEvent.press(screen.getByLabelText("Quay lại"));
    expect(await screen.findByText("Bước 3/4")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Quay lại"));
    expect(await screen.findByText("Bước 2/4")).toBeTruthy();
    expect([checked("mb"), checked("bidv")]).toEqual([false, true]);
    await fireEvent.press(screen.getByLabelText("Quay lại"));
    expect(await screen.findByText("Bước 1/4")).toBeTruthy();
    expect(screen.getByTestId("onb-name-input").props.value).toBe("Hoàng");

    // Forward again: steps 2 and 4 were unmounted and still have their input.
    await fireEvent.press(screen.getByTestId("onb-next"));
    await screen.findByText("Bước 2/4");
    expect([checked("mb"), checked("bidv")]).toEqual([false, true]);
    await fireEvent.press(screen.getByTestId("onb-next"));
    await fireEvent.press(await screen.findByTestId("perm-next"));
    await screen.findByText("Bước 4/4");
    expect(screen.getByText("TPBank")).toBeTruthy();
    expect(screen.getByTestId("onb-account-no").props.value).toBe("0123456789");
    expect(screen.getByTestId("onb-account-holder").props.value).toBe("HOANG");
  });

  it.each([
    ["/onboarding/apps", "Bước 1/4"],
    ["/onboarding/permissions", "Bước 2/4"],
    ["/onboarding/account", "Bước 3/4"],
  ])("%s opened directly goes back to %s", async (initialUrl, previous) => {
    await freshFile();
    await renderRouter("./app", { initialUrl });
    await fireEvent.press(await screen.findByLabelText("Quay lại"));
    expect(await screen.findByText(previous)).toBeTruthy();
  });

  it("a new run starts without the previous run's input", async () => {
    await freshFile({ completed: true, name: "Hoàng" });
    useOnboardingDraft.setState({ apps: ["mb"], account: { bank: null, accountNo: "1", holder: "A" } });
    await renderRouter("./app", { initialUrl: "/onboarding" });
    await screen.findByText("Bước 1/4");
    expect(useOnboardingDraft.getState()).toMatchObject({ apps: null, account: null });
  });
});

describe("Hồ sơ re-run entry", () => {
  it("resets the status and opens step 1 with the saved name", async () => {
    await freshFile({ completed: true, name: "Hoàng" });
    await renderRouter("./app", { initialUrl: "/profile" });
    await fireEvent.press(await screen.findByTestId("row-onboarding"));
    await screen.findByText("Chào bạn! Bạn tên gì?");
    await waitFor(() => expect(screen.getByTestId("onb-name-input").props.value).toBe("Hoàng"));
    expect(await repo().getOnboardingCompletedAt()).toBeNull();
  });
});
