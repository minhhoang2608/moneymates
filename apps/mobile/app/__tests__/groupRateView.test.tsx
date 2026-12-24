import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { fireEvent, renderRouter, screen } from "expo-router/testing-library";

import {
  createGroupRepository,
  createProfileRepository,
  createSettlementRepository,
  createGroupExpenseRepository,
} from "@/db/repositories";
import type { AnyDb } from "@/db/seed";
import { useThemeStore } from "@/stores/theme";
import { openTestDb } from "@/db/testing/testDb";

jest.mock("@expo-google-fonts/inter", () => ({ useFonts: () => [true, null] }));
jest.mock("@/db/DatabaseProvider", () => ({
  DatabaseProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@/db/client", () => {
  const db = new Proxy({}, { get: (_t, key) => (global.__GGROUPRATEVIEW_DB__ as never)[key] });
  return { db };
});

declare global {
  var __GGROUPRATEVIEW_DB__: object;
}

let file: string;
function freshFile() {
  file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "mm-grate-")), "test.db");
  global.__GGROUPRATEVIEW_DB__ = openTestDb(file).db;
}
const d = () => openTestDb(file).db as unknown as AnyDb;
const groupsRepo = () => createGroupRepository(d());

// Start on the list so the form has a screen to go back to, as in the app.
async function renderEdit(id?: string) {
  await renderRouter("./app", { initialUrl: id ? `/group/edit?id=${id}` : "/group/edit" });
  await screen.findByTestId("screen-group-edit");
  await screen.findByTestId("group-currency");
}

async function spend(groupId: string, memberIds: string[]) {
  await createGroupExpenseRepository(d()).createGroupExpense({
    groupId,
    amount: 20000,
    payerMemberId: memberIds[0],
    splitMode: "equal",
    shares: memberIds.map((m) => ({ memberId: m })),
    occurredAt: "2026-12-02T05:00:00Z",
  });
}

const save = async () => fireEvent.press(screen.getByTestId("group-save"));
async function pickCurrency(code: string) {
  await fireEvent.press(screen.getByTestId("group-currency-change"));
  await fireEvent.changeText(await screen.findByTestId("currency-search"), code);
  await fireEvent.press(await screen.findByTestId(`currency-option-${code}`));
}

afterEach(() => useThemeStore.setState({ preference: "auto", hydrated: false }));

beforeEach(async () => {
  freshFile();
  await createProfileRepository(d()).setDisplayName("Hoàng");
});

describe("Group rate field (view)", () => {
  it("shows the field only for a foreign currency", async () => {
    await renderEdit();
    expect(screen.queryByTestId("group-rate-input")).toBeNull();
    await pickCurrency("USD");
    expect(screen.getByTestId("group-rate-label")).toHaveTextContent("Tỷ giá sang tiền Việt (không bắt buộc)");
    expect(screen.getByTestId("group-rate-prefix")).toHaveTextContent("1 USD =");
    expect(screen.getByTestId("group-rate-hint")).toHaveTextContent(/Để trống cũng được/);
    await pickCurrency("VND");
    expect(screen.queryByTestId("group-rate-input")).toBeNull();
  });

  it("shows a saved rate again when reopened", async () => {
    const g = await groupsRepo().createGroup({ name: "Tokyo", currency: "JPY", exchange_rate: 1_705_000 });
    await renderEdit(g.id);
    expect(screen.getByTestId("group-rate-input").props.value).toBe("170,5");
    expect(screen.getByTestId("group-rate-hint")).toHaveTextContent(/Sửa được cho tới khi có người trả tiền/);
  });

  it("a payment locks the rate", async () => {
    const g = await groupsRepo().createGroup({
      name: "Seoul",
      currency: "USD",
      exchange_rate: 250_000_000,
      members: ["An"],
    });
    await spend(
      g.id,
      g.members.map((m) => m.id),
    );
    await createSettlementRepository(d()).markPaid(g.id, g.members[1].id, 1_000);
    await renderEdit(g.id);
    expect(screen.getByTestId("group-rate-input").props.editable).toBe(false);
    expect(screen.getByTestId("group-rate-hint")).toHaveTextContent(/Đã có người trả nên không sửa được tỷ giá/);
  });
});
