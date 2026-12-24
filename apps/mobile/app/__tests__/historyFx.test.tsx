import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { fireEvent, renderRouter, screen } from "expo-router/testing-library";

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

  it("AC5: VND-only users see no row", async () => {
    await seed("Đà Lạt", "VND", null, 100_000);
    await open("/history", "screen-history");
    await screen.findAllByText(/50\.000đ/);
    expect(screen.queryByTestId("history-unconverted-row")).toBeNull();
    await open("/stats", "screen-stats");
    expect(screen.queryByTestId("stats-unconverted-row")).toBeNull();
  });
});
