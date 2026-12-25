import { useExpenseChanges } from "@/stores/expenseChanges";
import * as safeArea from "react-native-safe-area-context";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { Alert } from "react-native";

import { act, fireEvent, renderRouter, screen, waitFor, within } from "expo-router/testing-library";

import * as MediaLibrary from "expo-media-library/legacy";
import * as Sharing from "expo-sharing";

import {
  createBankAccountRepository,
  createCategoryRepository,
  createGroupExpenseRepository,
  createGroupRepository,
  createProfileRepository,
  createSettlementRepository,
  createTransactionRepository,
} from "@/db/repositories";
import { seedFxGroup } from "@/e2e/fxSeed";
import { layout } from "@/theme";
import { StyleSheet } from "react-native";
import { loadOverview } from "@/lib/stats/loadOverview";
import type { AnyDb } from "@/db/seed";
import { generateVietQr } from "@/lib/vietqr";
import { openTestDb } from "@/db/testing/testDb";

jest.mock("@expo-google-fonts/inter", () => ({ useFonts: () => [true, null] }));
jest.mock("@/db/DatabaseProvider", () => ({
  DatabaseProvider: ({ children }: { children: React.ReactNode }) => children,
}));
// The hidden transfer image: no real SVG export in Jest.
jest.mock("@/components/share/QrImageTemplate", () => {
  const { View } = require("react-native");
  return {
    QrImageTemplate: ({ getRef }: { getRef?: (r: unknown) => void }) => {
      getRef?.({ toDataURL: (cb: (d: string) => void) => cb("BASE64PNG") });
      return <View testID="qr-image-template" />;
    },
  };
});
jest.mock("@/db/client", () => {
  const db = new Proxy({}, { get: (_t, key) => (global.__FXSEED_TEST_DB__ as never)[key] });
  return { db };
});

declare global {
  var __FXSEED_TEST_DB__: object;
}

let file: string;
beforeEach(() => {
  file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "mm-fxseed-")), "test.db");
  global.__FXSEED_TEST_DB__ = openTestDb(file).db;
});
const realFetch = global.fetch;
afterEach(() => {
  jest.restoreAllMocks();
  global.fetch = realFetch;
});

const d = () => openTestDb(file).db as unknown as AnyDb;

async function seeded() {
  await createProfileRepository(d()).setDisplayName("Hoàng");
  await seedFxGroup(d(), true, true);
  const [g] = await createGroupRepository(d()).listGroups();
  return g;
}
const flat = (n: unknown): string => (typeof n === "string" ? n : Array.isArray(n) ? n.map(flat).join("") : "");

describe("group-fx-summary flow against the real E2E seed (#957)", () => {
  it("shows every string the Maestro flow asserts", async () => {
    const g = await seeded();
    await renderRouter("./app", { initialUrl: `/group/summary?id=${g.id}` });
    await screen.findByTestId("screen-group-summary");
    await waitFor(() => expect(screen.getByText("Bình trả Tôi 923.000đ")).toBeTruthy());
    expect(screen.getAllByText("35,50 USD").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Tôi trả An 260.000đ").length).toBeGreaterThan(0);
    expect(screen.getAllByText("10,00 USD").length).toBeGreaterThan(0);
    expect(screen.getAllByText("1 USD = 26.000đ")).toHaveLength(1);
  });

  it("Groups tab shows New York in the caption and the card, so the flow taps the card id", async () => {
    await seeded();
    await renderRouter("./app", { initialUrl: "/groups" });
    await screen.findByTestId("screen-groups");
    await waitFor(() => expect(screen.getAllByText(/New York/).length).toBeGreaterThanOrEqual(2));
    expect(screen.getAllByTestId(/^group-card-/)).toHaveLength(1);
  });
});

describe("group detail → Tổng kết with the pay seed (#1003)", () => {
  it("opens the summary from the detail hero and shows the debt with an account", async () => {
    await createProfileRepository(d()).setDisplayName("Hoàng");
    await seedFxGroup(d(), true, true, true);
    const [g] = await createGroupRepository(d()).listGroups();
    await renderRouter("./app", { initialUrl: `/group/${g.id}` });
    fireEvent.press(await screen.findByTestId("group-summary"));
    await screen.findByTestId("screen-group-summary");
    await waitFor(() => expect(screen.getByText("Bình trả Tôi 923.000đ")).toBeTruthy());
    expect(screen.getAllByTestId(/^qr-/).length).toBeGreaterThan(0);
    expect(screen.getAllByTestId(/^mark-paid-/).length).toBeGreaterThan(0);
    screen.unmount();
    await act(async () => {});
  });
});
