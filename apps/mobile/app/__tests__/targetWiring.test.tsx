import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { fireEvent, renderRouter, screen } from "expo-router/testing-library";

import qr from "../../e2e/fixtures/qr.json";
import {
  createGroupExpenseRepository,
  createGroupRepository,
  createProfileRepository,
  createTransactionRepository,
} from "@/db/repositories";
import type { AnyDb } from "@/db/seed";
import { openTestDb } from "@/db/testing/testDb";
import { scanResultToRoute } from "@/lib/vietqr/scanRoute";
import { catId } from "@/testing/repoTestUtils";

jest.mock("@expo-google-fonts/inter", () => ({ useFonts: () => [true, null] }));
jest.mock("@/db/DatabaseProvider", () => ({
  DatabaseProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@/db/client", () => {
  const db = new Proxy({}, { get: (_t, key) => (global.__TW_TEST_DB__ as never)[key] });
  return { db };
});
jest.mock("@/lib/payConfirm/handOffDeps", () => ({
  makeHandOff: jest.fn(() => async () => ({ opened: true })),
}));

declare global {
  var __TW_TEST_DB__: object;
}

let file: string;
beforeEach(() => {
  file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "mm-tw-")), "test.db");
  global.__TW_TEST_DB__ = openTestDb(file).db;
});
const d = () => openTestDb(file).db as unknown as AnyDb;

async function until(check: () => Promise<boolean>) {
  for (let i = 0; i < 50; i++) {
    if (await check()) return;
    await new Promise((r) => setTimeout(r, 40));
  }
  throw new Error("condition not met");
}

async function seedGroup(name: string, members: string[], withRecentExpense: boolean) {
  await createProfileRepository(d()).setDisplayName("Hoàng");
  const g = await createGroupRepository(d()).createGroup({ name, members });
  if (withRecentExpense) {
    await createGroupExpenseRepository(d()).createGroupExpense({
      groupId: g.id,
      amount: 90000,
      payerMemberId: g.members[0].id,
      splitMode: "equal",
      shares: g.members.map((m) => ({ memberId: m.id })),
      occurredAt: new Date().toISOString(),
    });
  }
  return g;
}

const payUrl = () => {
  const r = scanResultToRoute(qr.dynamic);
  if (!r.ok) throw new Error("expected ok");
  return `/pay-confirm?${new URLSearchParams(r.href.params).toString()}`;
};

describe("Ghi vào default wiring", () => {
  it("manual entry defaults to the group used within 24h", async () => {
    await seedGroup("Đà Lạt", ["An"], true);
    await renderRouter("./app", { initialUrl: "/transaction/new" });
    await screen.findByTestId("payer-picker");
    expect(screen.getByText("Đà Lạt ›")).toBeTruthy();
    expect(screen.queryByTestId("money-source-row")).toBeNull();
  });

  it("manual entry defaults to the newest active group when none was used yet", async () => {
    await seedGroup("Đà Lạt", ["An"], false);
    await renderRouter("./app", { initialUrl: "/transaction/new" });
    await screen.findByTestId("payer-picker");
    expect(screen.getByText("Đà Lạt ›")).toBeTruthy();
    expect(screen.queryByTestId("money-source-row")).toBeNull();
  });

  it("AC3: with no group, manual entry says Chưa chọn nhóm, cannot save, and Tạo nhóm creates and selects one", async () => {
    await renderRouter("./app", { initialUrl: "/transaction/new" });
    expect(await screen.findByText("Chưa chọn nhóm · Chọn ›")).toBeTruthy();
    expect(screen.getByTestId("save-button")).toHaveTextContent("Chọn nhóm để tiếp tục");
    await fireEvent.press(screen.getByTestId("target-line"));
    expect(screen.queryByTestId("target-row-personal")).toBeNull();
    await fireEvent.press(await screen.findByTestId("target-create-group"));
    await screen.findByTestId("screen-group-edit");
    expect(screen).toHavePathname("/group/edit");
    await fireEvent.changeText(screen.getByTestId("group-name"), "Đà Lạt");
    await fireEvent.changeText(screen.getByTestId("member-add-input"), "An");
    await fireEvent.press(screen.getByTestId("member-add"));
    await fireEvent.press(screen.getByTestId("group-save"));
    await screen.findByTestId("payer-picker");
    expect(screen.getByText("Đà Lạt ›")).toBeTruthy();
    expect(await createTransactionRepository(d()).list()).toHaveLength(0);
  });

  it("opening from a group's detail screen wins over last-used", async () => {
    await seedGroup("Đà Lạt", ["An"], true);
    const lunch = await createGroupRepository(d()).createGroup({ name: "Ăn trưa văn phòng", members: ["Minh"] });
    await renderRouter("./app", { initialUrl: `/transaction/new?groupId=${lunch.id}` });
    await screen.findByTestId("payer-picker");
    expect(screen.getByText("Ăn trưa văn phòng ›")).toBeTruthy();
  });

  it("switching the target in the sheet keeps group mode and saves into the chosen group", async () => {
    const g = await seedGroup("Đà Lạt", ["An"], false);
    const lunch = await createGroupRepository(d()).createGroup({ name: "Ăn trưa", members: ["Minh"] });
    await renderRouter("./app", { initialUrl: `/transaction/new?groupId=${lunch.id}` });
    await screen.findByText("Ăn trưa ›");
    await fireEvent.press(screen.getByTestId("target-line"));
    await fireEvent.press(await screen.findByText("Đà Lạt"));
    await screen.findByTestId("payer-picker");
    expect(screen.queryByTestId("money-source-row")).toBeNull();
    await fireEvent.changeText(screen.getByTestId("amount-input"), "200000");
    await fireEvent.press(screen.getByTestId("category-row"));
    await fireEvent.press(await screen.findByTestId(`category-item-${catId("Ăn uống")}`));
    await fireEvent.press(screen.getByTestId("save-button"));
    await until(async () => (await createGroupExpenseRepository(d()).groupTotal(g.id)) === 200_000);
  });

  it("pay-confirm saves a QR payment into the default group split equally", async () => {
    const g = await seedGroup("Đà Lạt", ["An", "Bình", "Chi"], true);
    await renderRouter("./app", { initialUrl: payUrl() });
    expect(await screen.findByText("Đà Lạt ›")).toBeTruthy();
    expect(screen.getByText("Trong nhóm: người chi là Tôi, chia đều 4 người.")).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId("pay-amount"), "400000");
    await fireEvent.press(screen.getByTestId("pay-submit"));
    const repo = createGroupExpenseRepository(d());
    await until(async () => (await repo.listGroupExpenses(g.id)).length === 2);
    const row = (await repo.listGroupExpenses(g.id)).find((r) => r.source === "qr")!;
    expect(row.paid_by_member_id).toBe(g.members[0].id);
    expect(row.split_mode).toBe("equal");
    expect((await repo.getShares(row.id)).map((s) => s.amount)).toEqual([100_000, 100_000, 100_000, 100_000]);
  });

  it("AC3: pay-confirm with no group asks for one and writes nothing", async () => {
    await renderRouter("./app", { initialUrl: payUrl() });
    expect(await screen.findByText("Chưa chọn nhóm · Chọn ›")).toBeTruthy();
    expect(screen.getByTestId("pay-submit")).toHaveTextContent("Chọn nhóm để tiếp tục");
    await fireEvent.press(screen.getByTestId("pay-submit"));
    expect(await screen.findByTestId("target-sheet")).toBeTruthy();
    expect(screen.queryByTestId("target-row-personal")).toBeNull();
    expect(await createTransactionRepository(d()).list()).toHaveLength(0);
  });
});
