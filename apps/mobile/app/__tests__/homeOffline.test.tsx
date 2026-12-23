import { onlineManager } from "@tanstack/react-query";
import { fireEvent, renderRouter, screen, waitFor, within } from "expo-router/testing-library";

import { queryClient } from "@/api/QueryProvider";
import { createGroupExpenseRepository, createGroupRepository } from "@/db/repositories";
import type { AnyDb } from "@/db/seed";
import { openTestDb } from "@/db/testing/testDb";
import { catId } from "@/testing/repoTestUtils";

jest.mock("@expo-google-fonts/inter", () => ({ useFonts: () => [true, null] }));
jest.mock("@/db/DatabaseProvider", () => ({
  DatabaseProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@/db/client", () => {
  const db = new Proxy({}, { get: (_t, key) => (global.__HOME_OFFLINE_TEST_DB__ as never)[key] });
  return { db };
});

declare global {
  var __HOME_OFFLINE_TEST_DB__: object;
}

const originalFetch = global.fetch;

beforeEach(() => {
  queryClient.clear();
  global.__HOME_OFFLINE_TEST_DB__ = openTestDb().db;
  process.env.EXPO_PUBLIC_API_URL = "https://api.test/";
  // The network is off, and every request that is still made hangs.
  onlineManager.setOnline(false);
  global.fetch = jest.fn(() => new Promise(() => {})) as unknown as typeof fetch;
});
afterEach(() => {
  onlineManager.setOnline(true);
  global.fetch = originalFetch;
  delete process.env.EXPO_PUBLIC_API_URL;
});

it("AC5 (#581): Home, the day popup and a month change work with the network off", async () => {
  const db = global.__HOME_OFFLINE_TEST_DB__ as unknown as AnyDb;
  const g = await createGroupRepository(db).createGroup({ name: "Đà Lạt", members: ["An"] });
  const ids = g.members.map((m) => m.id);
  const now = new Date();
  await createGroupExpenseRepository(db).createGroupExpense({
    groupId: g.id,
    amount: 240_000,
    payerMemberId: ids[0],
    splitMode: "equal",
    shares: ids.map((memberId) => ({ memberId })),
    occurredAt: now.toISOString(),
    note: "Lẩu",
    categoryId: catId("Ăn uống", "expense"),
  });

  await renderRouter("./app", { initialUrl: "/" });
  await waitFor(() => expect(screen.getByTestId("overview-expense")).toHaveTextContent("120.000đ"));
  expect(screen.getByTestId("overview-receivable")).toHaveTextContent("120.000đ");
  expect(await screen.findByTestId("overview-recent-list")).toBeTruthy();

  const day = new Date(now.getTime() + 7 * 3_600_000).getUTCDate();
  await fireEvent.press(screen.getByTestId(`home-day-${day}`));
  expect(await within(await screen.findByTestId("day-sheet")).findByText("Lẩu")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("day-sheet-close"));

  await fireEvent.press(screen.getByTestId("home-prev-month"));
  await waitFor(() => expect(screen.getByTestId("overview-expense")).toHaveTextContent("0đ"));
});
