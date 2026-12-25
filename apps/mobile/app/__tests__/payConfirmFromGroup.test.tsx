import { fireEvent, renderRouter, screen, waitFor } from "expo-router/testing-library";

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import qr from "../../e2e/fixtures/qr.json";
import { createGroupExpenseRepository, createGroupRepository, createTransactionRepository } from "@/db/repositories";
import type { AnyDb } from "@/db/seed";
import { openTestDb } from "@/db/testing/testDb";
import { setHapticsEnabled } from "@/lib/haptics";
import { scanResultToRoute } from "@/lib/vietqr/scanRoute";

jest.mock("@expo-google-fonts/inter", () => ({ useFonts: () => [true, null] }));
jest.mock("@/db/DatabaseProvider", () => ({
  DatabaseProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@/db/client", () => {
  const db = new Proxy({}, { get: (_t, key) => (global.__PAY_TEST_DB__ as never)[key] });
  return { db };
});
const mockHandOff = jest.fn();
jest.mock("@/lib/payConfirm/handOffDeps", () => ({
  makeHandOff: jest.fn(
    () =>
      (...args: unknown[]) =>
        mockHandOff(...args),
  ),
}));

declare global {
  var __PAY_TEST_DB__: object;
}
const testDb = () => global.__PAY_TEST_DB__ as unknown as AnyDb;

const urlFor = (groupId?: string) => {
  const r = scanResultToRoute(qr.dynamic, { groupId });
  if (!r.ok) throw new Error("expected ok");
  return `/pay-confirm?${new URLSearchParams(r.href.params).toString()}`;
};

async function seed() {
  const repo = createGroupRepository(testDb());
  const nha = await repo.createGroup({
    name: "Nha tro",
    members: ["An", "Bình"],
    currency: "VND",
    exchange_rate: null,
  });
  const usd = await repo.createGroup({
    name: "Test USD",
    members: ["An", "Bình"],
    currency: "USD",
    exchange_rate: null,
  });
  // "Nha tro" is the last used group.
  await createGroupExpenseRepository(testDb()).createGroupExpense({
    groupId: nha.id,
    amount: 10000,
    payerMemberId: nha.members[0].id,
    splitMode: "equal",
    shares: nha.members.map((m) => ({ memberId: m.id })),
    occurredAt: new Date().toISOString(),
  });
  return { nha, usd };
}

describe("pay-confirm opened from a group (#973)", () => {
  beforeEach(() => {
    setHapticsEnabled(false);
    jest.clearAllMocks();
    mockHandOff.mockReset();
    mockHandOff.mockImplementation(async () => ({ opened: true }));
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "mm-payfrom-")), "test.db");
    global.__PAY_TEST_DB__ = openTestDb(file).db;
  });

  it("AC1: the group the scan started from beats the last used one", async () => {
    const { usd } = await seed();
    await renderRouter("./app", { initialUrl: urlFor(usd.id) });
    await screen.findByTestId("pay-submit");
    expect(screen.getByText("Test USD")).toBeTruthy();
    expect(screen.getByText("Ghi vào")).toBeTruthy();
  });

  it("without a group the last used one is kept", async () => {
    await seed();
    await renderRouter("./app", { initialUrl: urlFor() });
    await screen.findByTestId("pay-submit");
    expect(screen.getByText("Nha tro")).toBeTruthy();
    expect(screen.getByText("Ghi vào · dùng gần nhất")).toBeTruthy();
  });

  it("AC3: the user can still change the group, and the expense goes there", async () => {
    const { nha, usd } = await seed();
    await renderRouter("./app", { initialUrl: urlFor(usd.id) });
    await fireEvent.press(await screen.findByTestId("target-line"));
    await fireEvent.press(await screen.findByTestId(`target-row-${nha.id}`));
    await waitFor(() => expect(screen.getByText("Nha tro")).toBeTruthy());
    expect(screen.queryByTestId("pay-rate-input")).toBeNull();
    await fireEvent.press(screen.getByTestId("pay-submit"));
    await waitFor(() => expect(mockHandOff).toHaveBeenCalledTimes(1));
    const rows = await createTransactionRepository(testDb()).list();
    expect(rows.filter((r) => r.group_id === nha.id)).toHaveLength(2);
  });

  it("AC4: a foreign group without a rate asks for it right away", async () => {
    const { usd } = await seed();
    await renderRouter("./app", { initialUrl: urlFor(usd.id) });
    expect(await screen.findByTestId("pay-rate-input")).toBeTruthy();
    expect(screen.getByTestId("pay-submit").props.accessibilityState.disabled).toBe(true);
    await fireEvent.changeText(screen.getByTestId("pay-rate-input"), "26.000");
    expect(screen.getByTestId("pay-submit").props.accessibilityState.disabled).toBe(false);
  });
});
