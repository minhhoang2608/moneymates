import { act, fireEvent, waitFor } from "@testing-library/react-native";
import { router } from "expo-router";
import { renderRouter, screen } from "expo-router/testing-library";

import { createGroupRepository } from "@/db/repositories";
import { transactions } from "@/db/schema";
import type { AnyDb } from "@/db/seed";
import { openTestDb } from "@/db/testing/testDb";
import { useMate } from "@/stores/mate";
import { useThemeStore } from "@/stores/theme";

jest.mock("@expo-google-fonts/inter", () => ({ useFonts: () => [true, null] }));
jest.mock("@/db/DatabaseProvider", () => ({
  DatabaseProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@/db/client", () => {
  const db = new Proxy({}, { get: (_t, key) => (global.__MATE_FROM_GROUP_DB__ as never)[key] });
  return { db };
});
jest.mock("@/lib/network/useIsOnline", () => ({ useIsOnline: () => true }));
jest.setTimeout(30000);

declare global {
  var __MATE_FROM_GROUP_DB__: object;
}

const db = () => global.__MATE_FROM_GROUP_DB__ as unknown as AnyDb;
const rows = async () => (await db().select().from(transactions)).filter((r) => !r.deleted_at);

beforeEach(() => {
  global.__MATE_FROM_GROUP_DB__ = openTestDb().db;
  useMate.getState().reset();
  useThemeStore.setState({ preference: "light", hydrated: true });
});

/** "Test USD" is the last used group (created last); "Tokyo" (JPY) is older. */
async function seed() {
  const repo = createGroupRepository(db());
  const tokyo = await repo.createGroup({ name: "Tokyo", members: ["An"], currency: "JPY" });
  const usd = await repo.createGroup({ name: "Test USD", members: ["An"], currency: "USD" });
  return { tokyo: tokyo.id, usd: usd.id };
}

async function openMateAt(url: string) {
  await renderRouter("./app", { initialUrl: url });
  await fireEvent.press(await screen.findByTestId("mate-button", {}, { timeout: 5000 }));
  await screen.findByTestId("mate-group");
}
async function say(text: string) {
  await fireEvent.changeText(screen.getByTestId("mate-input"), text);
  await fireEvent.press(screen.getByTestId("mate-send"));
}
const header = () => screen.getByTestId("group-card-name");

it("AC1: opened on a group's page, Mate records into that group", async () => {
  const { tokyo } = await seed();
  await openMateAt(`/group/${tokyo}`);
  expect(header()).toHaveTextContent("Tokyo");
  await say("ramen 1500");
  expect(await screen.findByText("Đã thêm vào Tokyo")).toBeTruthy();
  const r = await rows();
  expect(r).toHaveLength(1);
  expect(r[0]).toMatchObject({ group_id: tokyo, currency: "JPY" });
});

it("AC1: opened on Tổng kết of a group, Mate uses that group", async () => {
  const { tokyo } = await seed();
  await openMateAt(`/group/summary?id=${tokyo}`);
  expect(header()).toHaveTextContent("Tokyo");
});

it("AC2: from Home the last used group is the default", async () => {
  await seed();
  await openMateAt("/groups");
  expect(header()).toHaveTextContent("Test USD");
});

it("AC3: a choice made with Đổi nhóm stays when Mate is reopened on the same page", async () => {
  const { tokyo, usd } = await seed();
  await openMateAt(`/group/${tokyo}`);
  await fireEvent.press(header());
  await fireEvent.press(await screen.findByTestId(`target-row-${usd}`));
  await waitFor(() => expect(header()).toHaveTextContent("Test USD"));
  await act(async () => {
    useMate.getState().closePopup();
    useMate.getState().openPopup();
  });
  expect(header()).toHaveTextContent("Test USD");
  await say("coffee 5");
  expect(await screen.findByText("Đã thêm vào Test USD")).toBeTruthy();
});

it("AC4: opened again from another group's page, Mate uses that group and keeps earlier messages", async () => {
  const { tokyo, usd } = await seed();
  await openMateAt(`/group/${tokyo}`);
  await say("ramen 1500");
  await screen.findByText("Đã thêm vào Tokyo");
  await act(async () => useMate.getState().closePopup());
  await act(async () => router.push(`/group/${usd}`));
  await act(async () => useMate.getState().openPopup());
  await waitFor(() => expect(header()).toHaveTextContent("Test USD"));
  expect(screen.getByText("Đã thêm vào Tokyo")).toBeTruthy();
  await say("coffee 5");
  expect(await screen.findByText("Đã thêm vào Test USD")).toBeTruthy();
});

it("AC2: from Home, an ended last used group is not preselected", async () => {
  const repo = createGroupRepository(db());
  await repo.createGroup({ name: "Tokyo", members: ["An"], currency: "JPY" });
  await repo.createGroup({ name: "Cũ", members: ["An"], start_date: "2020-01-01", end_date: "2020-01-05" });
  await openMateAt("/groups");
  expect(header()).toHaveTextContent("Tokyo");
});

it("AC2: after recording on a group's page, Home reopens Mate on that group", async () => {
  const { tokyo } = await seed();
  await openMateAt("/groups");
  expect(header()).toHaveTextContent("Test USD");
  await act(async () => useMate.getState().closePopup());
  await act(async () => router.push(`/group/${tokyo}`));
  await act(async () => useMate.getState().openPopup());
  await waitFor(() => expect(header()).toHaveTextContent("Tokyo"));
  await say("ramen 1500");
  await screen.findByText("Đã thêm vào Tokyo");
  await act(async () => useMate.getState().closePopup());
  await act(async () => router.push("/groups"));
  await act(async () => useMate.getState().openPopup());
  await waitFor(() => expect(header()).toHaveTextContent("Tokyo"));
});

it("AC3: a sentence naming another group still records there", async () => {
  const { tokyo, usd } = await seed();
  await openMateAt(`/group/${tokyo}`);
  await say("coffee 5 vào nhóm Test USD");
  expect(await screen.findByText("Đã thêm vào Test USD")).toBeTruthy();
  const r = await rows();
  expect(r).toHaveLength(1);
  expect(r[0]).toMatchObject({ group_id: usd });
});
