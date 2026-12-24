import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { fireEvent, renderRouter, screen, waitFor } from "expo-router/testing-library";

import { queryClient } from "@/api/QueryProvider";
import { createGroupExpenseRepository, createGroupRepository } from "@/db/repositories";
import type { AnyDb } from "@/db/seed";
import { openTestDb } from "@/db/testing/testDb";

jest.mock("@expo-google-fonts/inter", () => ({ useFonts: () => [true, null] }));
jest.mock("@/db/DatabaseProvider", () => ({
  DatabaseProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@/db/client", () => {
  const db = new Proxy({}, { get: (_t, key) => (global.__HOME_FX_TEST_DB__ as never)[key] });
  return { db };
});

declare global {
  var __HOME_FX_TEST_DB__: object;
}

beforeEach(() => {
  jest.useFakeTimers({
    now: new Date("2026-12-12T05:00:00Z"),
    doNotFake: [
      "setTimeout",
      "clearTimeout",
      "setInterval",
      "clearInterval",
      "setImmediate",
      "clearImmediate",
      "nextTick",
      "queueMicrotask",
      "requestAnimationFrame",
      "cancelAnimationFrame",
      "performance",
      "hrtime",
    ],
  });
  queryClient.clear();
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "mm-homefx-")), "test.db");
  global.__HOME_FX_TEST_DB__ = openTestDb(file).db;
});
afterEach(() => {
  jest.useRealTimers();
});

const db = () => global.__HOME_FX_TEST_DB__ as unknown as AnyDb;

/** Tôi paid `amount` split equally with An on 2026-12-05, so my share is half. */
async function seed(
  name: string,
  currency: string,
  exchange_rate: number | null,
  amount: number,
  occurredAt = "2026-12-05T03:00:00Z",
) {
  const g = await createGroupRepository(db()).createGroup({ name, currency, exchange_rate, members: ["An"] });
  const [me, an] = g.members.map((m) => m.id);
  await createGroupExpenseRepository(db()).createGroupExpense({
    groupId: g.id,
    amount,
    payerMemberId: me,
    splitMode: "equal",
    shares: [{ memberId: me }, { memberId: an }],
    occurredAt,
  });
  return g;
}

describe("Home with foreign groups (#897)", () => {
  it("AC1: month total and recent rows include the converted share", async () => {
    await seed("Đà Lạt", "VND", null, 1_000_000);
    await seed("Seoul", "USD", 260_000_000, 2000);
    await renderRouter("./app", { initialUrl: "/" });
    await screen.findByTestId("screen-overview");
    await waitFor(() => expect(screen.getByTestId("overview-expense")).toHaveTextContent("760.000đ"));
    expect(screen.queryByTestId("home-unconverted-row")).toBeNull();
    await waitFor(() => expect(screen.getByText("20,00 USD")).toBeTruthy());
  });

  it("AC2: a group without a rate shows the row; tapping opens Sửa nhóm", async () => {
    await seed("Đà Lạt", "VND", null, 1_000_000);
    const ny = await seed("New York", "USD", null, 24_000);
    await renderRouter("./app", { initialUrl: "/" });
    await screen.findByTestId("screen-overview");
    expect(await screen.findByText("Chưa quy đổi: 120,00 USD")).toBeTruthy();
    expect(screen.getByTestId("overview-expense")).toHaveTextContent("500.000đ");
    await fireEvent.press(screen.getByTestId("home-unconverted-row"));
    await screen.findByTestId("screen-group-edit");
    expect(screen).toHaveSearchParams({ id: ny.id });
  });

  it("AC5: a VND-only user sees no row", async () => {
    await seed("Đà Lạt", "VND", null, 1_000_000);
    await renderRouter("./app", { initialUrl: "/" });
    await screen.findByTestId("screen-overview");
    await waitFor(() => expect(screen.getByTestId("overview-expense")).toHaveTextContent("500.000đ"));
    expect(screen.queryByTestId("home-unconverted-row")).toBeNull();
  });

  it("AC3: the over-last-month alert uses converted amounts only", async () => {
    // Last month 1.000.000đ share; this month 1.300.000đ plus 50,00 USD without a rate.
    await seed("Đà Lạt", "VND", null, 2_000_000, "2026-11-05T03:00:00Z");
    await seed("Huế", "VND", null, 2_600_000, "2026-12-05T03:00:00Z");
    await seed("New York", "USD", null, 10_000);
    await renderRouter("./app", { initialUrl: "/" });
    await screen.findByTestId("screen-overview");
    expect(await screen.findByTestId("overview-banner")).toBeTruthy();
    expect(screen.getByText("Chưa quy đổi: 50,00 USD")).toBeTruthy();
  });

  it("AC3: an unconverted amount alone never raises the alert", async () => {
    await seed("Đà Lạt", "VND", null, 2_000_000, "2026-11-05T03:00:00Z");
    await seed("Huế", "VND", null, 2_000_000, "2026-12-05T03:00:00Z");
    await seed("New York", "USD", null, 100_000);
    await renderRouter("./app", { initialUrl: "/" });
    await screen.findByTestId("screen-overview");
    await screen.findByText("Chưa quy đổi: 500,00 USD");
    expect(screen.queryByTestId("overview-banner")).toBeNull();
  });
});
