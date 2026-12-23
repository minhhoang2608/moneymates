import { act, fireEvent, waitFor } from "@testing-library/react-native";
import { renderRouter, screen } from "expo-router/testing-library";
import { StyleSheet } from "react-native";

import { createGroupExpenseRepository, createGroupRepository } from "@/db/repositories";
import type { AnyDb } from "@/db/seed";
import { openTestDb } from "@/db/testing/testDb";
import { useMate } from "@/stores/mate";
import { useThemeStore } from "@/stores/theme";
import { darkColors, lightColors, tokensFor } from "@/theme/tokens";

jest.mock("@expo-google-fonts/inter", () => ({ useFonts: () => [true, null] }));
jest.mock("@/db/DatabaseProvider", () => ({
  DatabaseProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@/db/client", () => {
  const db = new Proxy({}, { get: (_t, key) => (global.__MATE_QUERY_DB__ as never)[key] });
  return { db };
});
jest.mock("@/lib/network/useIsOnline", () => ({ useIsOnline: () => false }));
jest.setTimeout(20000);

declare global {
  var __MATE_QUERY_DB__: object;
}

const db = () => global.__MATE_QUERY_DB__ as unknown as AnyDb;

beforeEach(() => {
  global.__MATE_QUERY_DB__ = openTestDb().db;
  useMate.getState().reset();
  useThemeStore.setState({ preference: "light", hydrated: true });
});

/** I paid 1.900.000đ, split by amount: An 950.000đ, Bình 550.000đ, Tôi 400.000đ. */
async function daLat() {
  const { id } = await createGroupRepository(db()).createGroup({ name: "Đà Lạt 12/2026", members: ["An", "Bình"] });
  const { members } = await createGroupRepository(db()).getGroup(id);
  await createGroupExpenseRepository(db()).createGroupExpense({
    groupId: id,
    amount: 1_900_000,
    payerMemberId: members[0].id,
    splitMode: "amount",
    shares: [400_000, 950_000, 550_000].map((amount, i) => ({ memberId: members[i].id, amount })),
    occurredAt: new Date().toISOString(),
    note: "khách sạn",
  });
  return id;
}

async function ask(url: string, text: string) {
  await renderRouter("./app", { initialUrl: url });
  await fireEvent.press(await screen.findByTestId("mate-button", {}, { timeout: 5000 }));
  await screen.findByTestId("mate-group");
  await fireEvent.changeText(screen.getByTestId("mate-input"), text);
  await fireEvent.press(screen.getByTestId("mate-send"));
  await screen.findByTestId("mate-answer");
}

it("AC1: lists who owes me and opens Tổng kết of the group, where the numbers are the same", async () => {
  const id = await daLat();
  await ask("/groups", "Ai còn nợ mình?");
  expect(screen.getByTestId("mate-answer-title")).toHaveTextContent("Còn thiếu bạn · 2 người");
  expect(screen.getByTestId("mate-answer-total")).toHaveTextContent("1.500.000đ");
  expect(screen.getByTestId("mate-answer-row-0")).toHaveTextContent("An950.000đ");
  expect(screen.getByTestId("mate-answer-row-1")).toHaveTextContent("Bình550.000đ");

  await fireEvent.press(screen.getByText("Mở Tổng kết để đòi tiền"));
  await waitFor(() => expect(screen).toHavePathname("/group/summary"));
  expect(screen).toHaveSearchParams({ id });
  expect(useMate.getState().open).toBe(false);
  expect(await screen.findByTestId("summary-remaining")).toHaveTextContent("1.500.000đ");

  // Leaving Tổng kết does not open the chat again.
  await fireEvent.press(screen.getByTestId("summary-back"));
  await waitFor(() => expect(screen).toHavePathname("/groups"));
  await act(async () => {});
  expect(useMate.getState().open).toBe(false);
});

it("on Tổng kết of the same group the link only closes the chat", async () => {
  const id = await daLat();
  await ask(`/group/summary?id=${id}`, "Ai còn nợ mình?");
  await fireEvent.press(screen.getByTestId("mate-answer-summary"));
  await act(async () => {});
  expect(useMate.getState().open).toBe(false);
  expect(screen.getAllByTestId("screen-group-summary", { includeHiddenElements: true })).toHaveLength(1);
});

it.each([
  ["light", lightColors],
  ["dark", darkColors],
] as const)("AC5: %s colours of ChatQuery", async (preference, colors) => {
  useThemeStore.setState({ preference, hydrated: true });
  await daLat();
  await ask("/groups", "Ai còn nợ mình?");
  const styleOf = (id: string) => StyleSheet.flatten(screen.getByTestId(id).props.style);
  expect(styleOf("mate-answer").backgroundColor).toBe(colors.surface);
  expect(styleOf("mate-answer-title").color).toBe(colors.textMuted);
  expect(styleOf("mate-answer-total").color).toBe(colors.text);
  expect(styleOf("mate-answer-row-0").borderTopColor).toBe(colors.divider);
  expect(styleOf("mate-answer-summary").backgroundColor).toBe(tokensFor(preference).pastels.violet.bg);
  expect(StyleSheet.flatten(screen.getByText("Mở Tổng kết để đòi tiền").props.style).color).toBe(colors.primary);
});
