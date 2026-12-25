import { BackHandler } from "react-native";
import { usePreventRemove } from "expo-router";
import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";

import { AddExpenseSheet } from "../AddExpenseSheet";
import type { ParseBillResponse } from "@/api/parseBill";
import { createGroupRepository } from "@/db/repositories";
import type { AnyDb } from "@/db/seed";
import { useAddExpenseDraft } from "@/stores/addExpenseDraft";
import { catId, setup } from "@/testing/repoTestUtils";

jest.mock("@/theme/ThemeProvider", () => ({ useTheme: () => require("@/theme/tokens").tokensFor("light") }));
jest.mock("@/api/features", () => ({
  useAiAvailable: () => ({ available: false }),
  useRefreshFeatures: () => jest.fn(),
  useCheckingFeatures: () => false,
}));
jest.mock("expo-router", () => ({ router: { push: jest.fn() }, usePreventRemove: jest.fn() }));
jest.mock("@/lib/photoPicker", () => ({ persistAttachment: (uri: string) => uri }));
jest.setTimeout(20000);

import fixture from "../../../../e2e/fixtures/bill.json";

const BILL = fixture.response as ParseBillResponse;

/** The nearest Modal around a node: what Android Back reaches first. */
function modalOf(testID: string) {
  let node = screen.getByTestId(testID).parent;
  while (node && !("onRequestClose" in node.props)) node = node.parent;
  return node!;
}

async function mountSheet(onClose = jest.fn(), groups = ["Nhóm test"]) {
  const s = setup(() => <AddExpenseSheet onClose={onClose} />);
  const repo = createGroupRepository(s.db as unknown as AnyDb);
  for (const name of groups) await repo.createGroup({ name, members: ["An", "Bình"] });
  await s.mount();
  await screen.findByTestId("add-expense-sheet");
  await waitFor(() => expect(screen.getAllByTestId(/^payer-/).length).toBeGreaterThan(1));
  return onClose;
}

function expectFormKept(onClose: jest.Mock) {
  expect(screen.getByTestId("amount-preview")).toBeTruthy();
  expect(screen.queryByTestId("discard-popup")).toBeNull();
  expect(onClose).not.toHaveBeenCalled();
}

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

  it("has no Back listener after Tiếp tục, so Back falls through to navigation", async () => {
    const handlers: (() => boolean)[] = [];
    const remove = jest.fn();
    jest.spyOn(BackHandler, "addEventListener").mockImplementation(((_: string, h: () => boolean) => {
      handlers.push(h);
      return { remove };
    }) as never);
    await mountSheet();
    await fireEvent(screen.getByTestId("amount-input"), "focus");
    await screen.findByTestId("amount-pad");
    await waitFor(() => expect(handlers).toHaveLength(1));
    await fireEvent.press(screen.getByTestId("amount-continue"));
    expect(screen.queryByTestId("amount-pad")).toBeNull();
    expect(remove).toHaveBeenCalledTimes(1);
  });
});

describe("Back on the other layers closes only that layer (#1054)", () => {
  it("Đổi cách chia", async () => {
    const onClose = await mountSheet();
    await fireEvent.press(screen.getByTestId("split-row"));
    await screen.findByTestId("split-sheet");
    await act(async () => modalOf("split-sheet").props.onRequestClose());
    await waitFor(() => expect(screen.queryByTestId("split-sheet")).toBeNull());
    expectFormKept(onClose);
  });

  it("Chia theo món", async () => {
    const onClose = await mountSheet();
    await act(async () => useAddExpenseDraft.getState().applyBill("file:///bill.jpg", BILL, catId("Ăn uống")));
    await fireEvent.press(await screen.findByTestId("bill-items-button"));
    await screen.findByTestId("bill-items-sheet");
    await act(async () => modalOf("bill-items-sheet").props.onRequestClose());
    await waitFor(() => expect(screen.queryByTestId("bill-items-sheet")).toBeNull());
    expectFormKept(onClose);
  });

  it("Đổi nhóm", async () => {
    const onClose = await mountSheet(jest.fn(), ["Nhóm một", "Nhóm hai"]);
    await fireEvent.press(screen.getByTestId("group-card"));
    await screen.findByTestId("target-sheet");
    await act(async () => modalOf("target-sheet").props.onRequestClose());
    await waitFor(() => expect(screen.queryByTestId("target-sheet")).toBeNull());
    expectFormKept(onClose);
  });
});

describe("The form's discard guard is unchanged (#1054)", () => {
  type Opts = { repeat: () => void };
  const lastGuard = () => {
    const calls = (usePreventRemove as jest.Mock).mock.calls;
    return calls[calls.length - 1] as [boolean, (o: Opts) => void];
  };

  it("a dirty draft prevents removal and shows the discard popup", async () => {
    await mountSheet();
    expect(lastGuard()[0]).toBe(false);
    await fireEvent.changeText(screen.getByTestId("note-input"), "Cà phê");
    await waitFor(() => expect(lastGuard()[0]).toBe(true));
    await act(async () => lastGuard()[1]({ repeat: jest.fn() }));
    expect(await screen.findByTestId("discard-popup")).toBeTruthy();
  });

  it("a clean form does not prevent removal", async () => {
    await mountSheet();
    expect(lastGuard()[0]).toBe(false);
    expect(screen.queryByTestId("discard-popup")).toBeNull();
  });
});
