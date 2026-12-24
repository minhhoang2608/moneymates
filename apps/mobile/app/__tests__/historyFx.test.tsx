import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { StyleSheet } from "react-native";
import { fireEvent, renderRouter, screen, waitFor } from "expo-router/testing-library";

import { createGroupExpenseRepository, createGroupRepository } from "@/db/repositories";
import type { AnyDb } from "@/db/seed";
import { openTestDb } from "@/db/testing/testDb";

jest.mock("@expo-google-fonts/inter", () => ({ useFonts: () => [true, null] }));
jest.mock("@/db/DatabaseProvider", () => ({
  DatabaseProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@/db/client", () => {
  const db = new Proxy({}, { get: (_t, key) => (global.__FX_TEST_DB__ as never)[key] });
  return { db };
});

declare global {
  var __FX_TEST_DB__: object;
}

let file: string;
const d = () => openTestDb(file).db as unknown as AnyDb;

/** A group where Tôi paid `amount` split equally with An, so An owes me half. */
async function seed(name: string, currency: string, exchange_rate: number | null, amount: number) {
  const groups = createGroupRepository(d());
  const g = await groups.createGroup({ name, currency, exchange_rate, members: ["An"] });
  const [me, an] = g.members.map((m) => m.id);
  await createGroupExpenseRepository(d()).createGroupExpense({
    groupId: g.id,
    amount,
    payerMemberId: me,
    splitMode: "equal",
    shares: [{ memberId: me }, { memberId: an }],
    occurredAt: new Date().toISOString(),
  });
  return g;
}

beforeEach(() => {
  file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "mm-histfx-")), "test.db");
  global.__FX_TEST_DB__ = openTestDb(file).db;
});

async function open(url: "/history" | "/stats", id: string) {
  await renderRouter("./app", { initialUrl: url });
  await screen.findByTestId(id);
}

describe("Lịch sử and Thống kê with foreign groups (#898)", () => {
  it("AC1: the day total adds the converted USD share to the VND share", async () => {
    await seed("Đà Lạt", "VND", null, 1_000_000);
    await seed("Seoul", "USD", 260_000_000, 2000);
    await open("/history", "screen-history");
    expect(await screen.findByText(/760\.000đ/)).toBeTruthy();
    expect(screen.queryByTestId("history-unconverted-row")).toBeNull();
  });

  it("AC2: a group without a rate shows the row in both screens and opens Sửa nhóm", async () => {
    await seed("Đà Lạt", "VND", null, 100_000);
    const usd = await seed("New York", "USD", null, 24_000);
    await open("/history", "screen-history");
    expect(await screen.findByText("Chưa quy đổi: 120,00 USD")).toBeTruthy();
    expect(screen.getAllByText(/50\.000đ/).length).toBeGreaterThan(0);
    await fireEvent.press(screen.getByTestId("history-unconverted-row"));
    await screen.findByTestId("screen-group-edit");
    expect(screen).toHaveSearchParams({ id: usd.id });
  });

  it("AC2/AC3: Thống kê leaves the unconverted amount out of the total and shows the row", async () => {
    await seed("Đà Lạt", "VND", null, 100_000);
    await seed("New York", "USD", null, 24_000);
    await open("/stats", "screen-stats");
    expect(await screen.findByText("Chưa quy đổi: 120,00 USD")).toBeTruthy();
    expect(screen.getByTestId("stats-total")).toHaveTextContent("50.000đ");
    expect(screen.getByTestId("stats-unconverted-row")).toBeTruthy();
  });

  it("E2E seed: my 1/3 share of 180 USD shows as Chưa quy đổi: 60,00 USD in Lịch sử and Thống kê (#953)", async () => {
    const g = await createGroupRepository(d()).createGroup({
      name: "New York",
      currency: "USD",
      exchange_rate: null,
      members: ["An", "Bình"],
    });
    await createGroupExpenseRepository(d()).createGroupExpense({
      groupId: g.id,
      amount: 18_000,
      payerMemberId: g.members[0].id,
      splitMode: "equal",
      shares: g.members.map((m) => ({ memberId: m.id })),
      occurredAt: new Date().toISOString(),
    });
    await open("/history", "screen-history");
    expect(await screen.findByText("Chưa quy đổi: 60,00 USD")).toBeTruthy();
    await open("/stats", "screen-stats");
    expect(await screen.findByText("Chưa quy đổi: 60,00 USD")).toBeTruthy();
  });

  it("AC5: VND-only users see no row", async () => {
    await seed("Đà Lạt", "VND", null, 100_000);
    await open("/history", "screen-history");
    await screen.findAllByText(/50\.000đ/);
    expect(screen.queryByTestId("history-unconverted-row")).toBeNull();
    await open("/stats", "screen-stats");
    expect(screen.queryByTestId("stats-unconverted-row")).toBeNull();
  });

  it("AC2: after adding the rate the row is gone and Lịch sử counts the converted amount", async () => {
    await seed("Đà Lạt", "VND", null, 100_000);
    const usd = await seed("New York", "USD", null, 24_000);
    await open("/history", "screen-history");
    await screen.findByTestId("history-unconverted-row");
    expect(screen.queryByText(/3\.120\.000đ/)).toBeNull();
    await createGroupRepository(d()).updateGroup(usd.id, { exchange_rate: 260_000_000 });
    // 120,00 USD at 26.000 = 3.120.000đ, plus the 50.000đ VND share.
    await open("/history", "screen-history");
    expect(await screen.findByText(/3\.170\.000đ/)).toBeTruthy();
    expect(screen.queryByTestId("history-unconverted-row")).toBeNull();
  });

  it("AC2: after adding the rate the row is gone and Thống kê counts the converted amount", async () => {
    await seed("Đà Lạt", "VND", null, 100_000);
    const usd = await seed("New York", "USD", null, 24_000);
    await createGroupRepository(d()).updateGroup(usd.id, { exchange_rate: 260_000_000 });
    await open("/stats", "screen-stats");
    await waitFor(() => expect(screen.getByTestId("stats-total")).toHaveTextContent("3.170.000đ"));
    expect(screen.queryByTestId("stats-unconverted-row")).toBeNull();
  });

  it("AC3: the 6-month trend leaves the unconverted amount out", async () => {
    await seed("Đà Lạt", "VND", null, 100_000);
    await seed("New York", "USD", null, 240_000); // 1.200,00 USD, my share 600,00 USD
    await open("/stats", "screen-stats");
    await screen.findByTestId("stats-unconverted-row");
    // Only the 50.000đ VND share counts, so the current month fills the chart.
    const h = (i: number) => StyleSheet.flatten(screen.getByTestId(`stats-trend-bar-${i}`).props.style).height;
    expect(h(5)).toBe(100);
    expect(h(4)).toBe(0);
  });

  it("the row follows the group chip: picking another group hides it", async () => {
    const vnd = await seed("Đà Lạt", "VND", null, 100_000);
    await seed("New York", "USD", null, 24_000);
    await open("/history", "screen-history");
    await screen.findByTestId("history-unconverted-row");
    await fireEvent.press(screen.getByTestId("history-chip-group"));
    await fireEvent.press(await screen.findByTestId(`history-pick-group-${vnd.id}`));
    await waitFor(() => expect(screen.queryByTestId("history-unconverted-row")).toBeNull());
  });
});
