import { BackHandler } from "react-native";
import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";

import { AddExpenseSheet } from "../AddExpenseSheet";
import { createGroupRepository } from "@/db/repositories";
import type { AnyDb } from "@/db/seed";
import { useAddExpenseDraft } from "@/stores/addExpenseDraft";
import { setup } from "@/testing/repoTestUtils";

jest.mock("@/theme/ThemeProvider", () => ({ useTheme: () => require("@/theme/tokens").tokensFor("light") }));
jest.mock("@/api/features", () => ({
  useAiAvailable: () => ({ available: false }),
  useRefreshFeatures: () => jest.fn(),
  useCheckingFeatures: () => false,
}));
jest.mock("expo-router", () => ({ router: { push: jest.fn() }, usePreventRemove: jest.fn() }));
jest.setTimeout(20000);

beforeEach(() => useAddExpenseDraft.getState().reset());
afterEach(() => jest.restoreAllMocks());

describe("Back on the number pad (#1054)", () => {
  it("closes only the pad, keeps the amount and removes its listener", async () => {
    const handlers: (() => boolean)[] = [];
    const remove = jest.fn();
    jest.spyOn(BackHandler, "addEventListener").mockImplementation(((_: string, h: () => boolean) => {
      handlers.push(h);
      return { remove };
    }) as never);
    const onClose = jest.fn();
    const s = setup(() => <AddExpenseSheet onClose={onClose} />);
    await createGroupRepository(s.db as unknown as AnyDb).createGroup({ name: "Nhóm test", members: ["An", "Bình"] });
    await s.mount();
    await screen.findByTestId("add-expense-sheet");
    await waitFor(() => expect(screen.getAllByTestId(/^payer-/).length).toBeGreaterThan(1));

    expect(handlers).toHaveLength(0);
    await fireEvent(screen.getByTestId("amount-input"), "focus");
    await screen.findByTestId("amount-pad");
    for (const k of ["8", "8", "0", "0", "0"]) await fireEvent.press(screen.getByTestId(`pad-key-${k}`));
    await waitFor(() => expect(handlers).toHaveLength(1));

    let handled = false;
    await act(async () => {
      handled = handlers[handlers.length - 1]();
    });
    expect(handled).toBe(true);
    expect(screen.queryByTestId("amount-pad")).toBeNull();
    expect(screen.getByTestId("amount-preview")).toBeTruthy();
    expect(screen.getByTestId("amount-input").props.value).toMatch(/88/);
    expect(screen.queryByTestId("discard-popup")).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    expect(remove).toHaveBeenCalled();
  });
});
