import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { fireEvent, renderRouter, screen, waitFor } from "expo-router/testing-library";

import { createGroupExpenseRepository, createGroupRepository } from "@/db/repositories";
import type { AnyDb } from "@/db/seed";
import { openTestDb } from "@/db/testing/testDb";

jest.mock("@expo-google-fonts/inter", () => ({ useFonts: () => [true, null] }));
jest.mock("@/db/DatabaseProvider", () => ({
  DatabaseProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@/db/client", () => {
  const db = new Proxy({}, { get: (_t, key) => (global.__GROUP_TEST_DB__ as never)[key] });
  return { db };
});

declare global {
  var __GROUP_TEST_DB__: object;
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
    occurredAt: "2099-01-01T03:00:00Z",
  });
  return g;
}

beforeEach(() => {
  file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "mm-grpfx-")), "test.db");
  global.__GROUP_TEST_DB__ = openTestDb(file).db;
});

async function renderList() {
  await renderRouter("./app", { initialUrl: "/groups" });
  await screen.findByTestId("screen-groups");
}

describe("Nhóm page with foreign groups (#896)", () => {
  it("AC1: converted totals and cards in the group's own currency", async () => {
    await seed("Đà Lạt", "VND", null, 100_000);
    const usd = await seed("Seoul", "USD", 260_000_000, 2000);
    await renderList();
    expect(await screen.findByText("Còn được nhận 10,00 USD")).toBeTruthy();
    expect(screen.getByTestId(`group-card-${usd.id}`)).toBeTruthy();
    expect(screen.getByText("20,00 USD")).toBeTruthy();
    expect(screen.getByText("Còn được nhận 50.000đ")).toBeTruthy();
    expect(screen.getByTestId("groups-receivable-amount")).toHaveTextContent("310.000đ");
    expect(screen.queryByTestId("unconverted-row")).toBeNull();
  });

  it("AC2: a group without a rate shows the row and opens Sửa nhóm", async () => {
    await seed("Đà Lạt", "VND", null, 100_000);
    const usd = await seed("New York", "USD", null, 24_000);
    await renderList();
    expect(await screen.findByText("Chưa quy đổi: 120,00 USD")).toBeTruthy();
    expect(screen.getByTestId("groups-receivable-amount")).toHaveTextContent("50.000đ");
    await fireEvent.press(screen.getByTestId("unconverted-row"));
    await screen.findByTestId("screen-group-edit");
    expect(screen).toHavePathname("/group/edit");
    expect(screen).toHaveSearchParams({ id: usd.id });
  });

  it("AC4: a VND-only list has no row", async () => {
    await seed("Đà Lạt", "VND", null, 100_000);
    await renderList();
    expect(await screen.findByText("Còn được nhận 50.000đ")).toBeTruthy();
    expect(screen.queryByTestId("unconverted-row")).toBeNull();
  });

  it("AC (#989): saving the rate from the row clears it and adds the VND total", async () => {
    await seed("New York", "USD", null, 24_000);
    await renderList();
    await fireEvent.press(await screen.findByTestId("unconverted-row"));
    await screen.findByTestId("screen-group-edit");
    await fireEvent.changeText(screen.getByTestId("group-rate-input"), "26.000");
    await fireEvent.press(screen.getByTestId("group-save"));
    await screen.findByTestId("screen-groups");
    await waitFor(() => expect(screen.queryByTestId("unconverted-row")).toBeNull());
    expect(screen.getByTestId("groups-receivable-amount")).toHaveTextContent("3.120.000đ");
  });
});
