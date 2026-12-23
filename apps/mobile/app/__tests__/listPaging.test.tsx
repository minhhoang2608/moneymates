import { act, fireEvent, renderRouter, screen, waitFor } from "expo-router/testing-library";

import { buildPerfDataset } from "@/db/perf/perfDataset";
import { seedPerfData } from "@/db/perf/seedPerfData";
import type { AnyDb } from "@/db/seed";
import { openTestDb } from "@/db/testing/testDb";

import { HISTORY_INITIAL_ITEMS, HISTORY_PAGE_SIZE } from "../(tabs)/history";
import { GROUP_INITIAL_ITEMS, GROUP_PAGE_SIZE } from "../group/[id]";

jest.mock("@expo-google-fonts/inter", () => ({ useFonts: () => [true, null] }));
jest.mock("@/db/DatabaseProvider", () => ({
  DatabaseProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@/db/client", () => {
  const db = new Proxy({}, { get: (_t, key) => (global.__PAGING_TEST_DB__ as never)[key] });
  return { db };
});

declare global {
  var __PAGING_TEST_DB__: object;
}

const data = buildPerfDataset();

beforeAll(async () => {
  const { db } = openTestDb();
  await seedPerfData(db as unknown as AnyDb, data);
  global.__PAGING_TEST_DB__ = db;
});

type ListProps = { data: { kind: string }[]; onEndReached: () => void };
const list = (testID: string) => screen.getByTestId(testID).props as ListProps;
const loadedRows = (testID: string, kind: string) => list(testID).data.filter((i) => i.kind === kind).length;

describe("paged lists on the seed (#582 AC1)", () => {
  it("Lịch sử loads one page, mounts a window of it, and loads the next page at the end of the list", async () => {
    // All months: the whole 5.000-expense seed is in the list.
    await renderRouter("./app", { initialUrl: "/history" });
    await fireEvent.press(await screen.findByTestId("history-chip-month"));
    await fireEvent.press(await screen.findByTestId("history-pick-all"));
    await waitFor(() => expect(loadedRows("history-list", "row")).toBeGreaterThanOrEqual(HISTORY_PAGE_SIZE));

    const first = loadedRows("history-list", "row");
    expect(HISTORY_PAGE_SIZE).toBe(30);
    // A page ends with a whole day, so it can be a little longer than the page size.
    expect(first).toBeLessThan(2 * HISTORY_PAGE_SIZE);
    const mounted = () => screen.getAllByTestId(/^history-row-anim-/).length;
    expect(mounted()).toBeLessThanOrEqual(HISTORY_INITIAL_ITEMS);

    await act(async () => list("history-list").onEndReached());
    await waitFor(() => expect(loadedRows("history-list", "row")).toBeGreaterThanOrEqual(first + HISTORY_PAGE_SIZE));
    expect(loadedRows("history-list", "row")).toBeLessThan(first + 2 * HISTORY_PAGE_SIZE);
    expect(mounted()).toBeLessThan(loadedRows("history-list", "row"));
  });

  it("the expenses of a group load page by page until the last one", async () => {
    const groupId = data.groups[0].id!;
    const all = data.transactions.filter((t) => t.group_id === groupId && t.deleted_at == null).length;
    expect(all).toBeGreaterThan(3 * GROUP_PAGE_SIZE);
    await renderRouter("./app", { initialUrl: `/group/${groupId}` });
    await screen.findByTestId("group-expense-list");
    const loaded = () => loadedRows("group-expense-list", "expense");
    expect(loaded()).toBe(GROUP_PAGE_SIZE);
    const mounted = () => screen.getAllByTestId(/^group-expense-edit-/).length;
    expect(mounted()).toBeLessThanOrEqual(GROUP_INITIAL_ITEMS);

    await act(async () => list("group-expense-list").onEndReached());
    await waitFor(() => expect(loaded()).toBe(2 * GROUP_PAGE_SIZE));
    expect(mounted()).toBeLessThan(loaded());

    for (let i = 0; i < Math.ceil(all / GROUP_PAGE_SIZE); i++) {
      await act(async () => list("group-expense-list").onEndReached());
    }
    await waitFor(() => expect(loaded()).toBe(all));
    const ids = list("group-expense-list").data.flatMap((i) => ("row" in i ? [(i.row as { id: string }).id] : []));
    expect(new Set(ids).size).toBe(all);
  });
});
