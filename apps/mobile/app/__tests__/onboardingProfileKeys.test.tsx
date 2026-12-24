import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { fireEvent, renderRouter, screen, waitFor } from "expo-router/testing-library";
import { Keyboard } from "react-native";

import { createProfileRepository } from "@/db/repositories";
import type { AnyDb } from "@/db/seed";
import { openTestDb } from "@/db/testing/testDb";
import { useOnboardingDraft } from "@/stores/onboardingDraft";

jest.mock("@expo-google-fonts/inter", () => ({ useFonts: () => [true, null] }));
jest.mock("@/db/DatabaseProvider", () => ({
  DatabaseProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@/db/client", () => {
  const db = new Proxy({}, { get: (_t, key) => (global.__ONBKEYS_TEST_DB__ as never)[key] });
  return { db };
});

declare global {
  var __ONBKEYS_TEST_DB__: object;
}

let file: string;

beforeEach(() => {
  useOnboardingDraft.getState().reset();
  jest.spyOn(Keyboard, "dismiss").mockImplementation(() => undefined);
  file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "mm-onbkeys-")), "test.db");
  global.__ONBKEYS_TEST_DB__ = openTestDb(file).db;
});
afterEach(() => jest.restoreAllMocks());

const profile = () => createProfileRepository(openTestDb(file).db as unknown as AnyDb);

describe("onboarding name keyboard key", () => {
  it("AC1: Hoàn tất runs the same step as Tiếp tục", async () => {
    await renderRouter("./app", { initialUrl: "/onboarding" });
    await screen.findByText("Chào bạn! Bạn tên gì?");
    const input = screen.getByTestId("onb-name-input");
    expect(input.props.returnKeyType).toBe("done");
    await fireEvent.changeText(input, "Hoàng");
    await fireEvent(input, "submitEditing");
    expect(await screen.findByText("Bước 2/4")).toBeTruthy();
    expect((await profile().getProfile()).display_name).toBe("Hoàng");
  });

  it("AC2: an empty name shows the error and stays on step 1", async () => {
    await renderRouter("./app", { initialUrl: "/onboarding" });
    await screen.findByText("Chào bạn! Bạn tên gì?");
    const input = screen.getByTestId("onb-name-input");
    await fireEvent.changeText(input, "  ");
    await fireEvent(input, "submitEditing");
    expect(await screen.findByTestId("onb-name-error")).toBeTruthy();
    expect(screen.getByText("Bước 1/4")).toBeTruthy();
  });

  it("AC3: key and button together save once", async () => {
    await renderRouter("./app", { initialUrl: "/onboarding" });
    await screen.findByText("Chào bạn! Bạn tên gì?");
    const input = screen.getByTestId("onb-name-input");
    await fireEvent.changeText(input, "Hoàng");
    fireEvent(input, "submitEditing");
    fireEvent.press(screen.getByTestId("onb-next"));
    await waitFor(() => expect(screen.getByText("Bước 2/4")).toBeTruthy());
    expect((await profile().getProfile()).display_name).toBe("Hoàng");
  });
});
