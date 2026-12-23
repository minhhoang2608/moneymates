import { fireEvent, renderRouter, screen, waitFor } from "expo-router/testing-library";

import { db } from "@/db/client";
import { createTransactionRepository } from "@/db/repositories";
import type { AnyDb } from "@/db/seed";
import { catId } from "@/testing/repoTestUtils";

jest.mock("@expo-google-fonts/inter", () => ({ useFonts: () => [true, null] }));
jest.mock("@/db/DatabaseProvider", () => ({
  DatabaseProvider: ({ children }: { children: React.ReactNode }) => children,
}));

/** v1.1: personal rows are saved but hidden, so Home shows no row for them. */
async function expectSavedButHidden() {
  const rows = await createTransactionRepository(db as unknown as AnyDb).list();
  expect(rows.map((r) => r.amount)).toContain(50_000);
  expect(screen.queryByText("−50.000đ")).toBeNull();
}

describe("manual entry flow (mirrors .maestro/manual-entry.yaml)", () => {
  it("AC1/AC6: + → Nhập tay → 50k Ăn uống → saved (hidden from Tổng quan)", async () => {
    await renderRouter("./app", { initialUrl: "/" });
    await fireEvent.press(screen.getByTestId("overview-add-button"));
    await fireEvent.press(await screen.findByTestId("entry-menu-manual"));
    expect(await screen.findByTestId("transaction-form")).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId("amount-input"), "50k");
    await fireEvent.press(screen.getByTestId("category-row"));
    await fireEvent.press(await screen.findByTestId(`category-item-${catId("Ăn uống")}`));
    await fireEvent.press(screen.getByTestId("save-button"));
    await waitFor(() => expect(screen.getByTestId("screen-overview")).toBeTruthy());
    await expectSavedButHidden();
  });

  it("AC5: manual entry works with AI unavailable (offline)", async () => {
    const original = global.fetch;
    global.fetch = jest.fn(async () => {
      throw new Error("offline");
    }) as unknown as typeof fetch;
    try {
      await renderRouter("./app", { initialUrl: "/" });
      await fireEvent.press(screen.getByTestId("overview-add-button"));
      await fireEvent.press(await screen.findByTestId("entry-menu-manual"));
      await fireEvent.changeText(await screen.findByTestId("amount-input"), "50k");
      await fireEvent.press(screen.getByTestId("category-row"));
      await fireEvent.press(await screen.findByTestId(`category-item-${catId("Ăn uống")}`));
      await fireEvent.press(screen.getByTestId("save-button"));
      await waitFor(() => expect(screen.getByTestId("screen-overview")).toBeTruthy());
      await expectSavedButHidden();
    } finally {
      global.fetch = original;
    }
  });

  it("manual entry works with AI disabled by /me/features", async () => {
    const original = global.fetch;
    global.fetch = jest.fn(async () => ({
      ok: true,
      json: async () => ({ ai_enabled: false, ai_parse_text: false, ai_parse_bill: false }),
    })) as unknown as typeof fetch;
    try {
      await renderRouter("./app", { initialUrl: "/" });
      await fireEvent.press(screen.getByTestId("overview-add-button"));
      await fireEvent.press(await screen.findByTestId("entry-menu-manual"));
      await fireEvent.changeText(await screen.findByTestId("amount-input"), "50k");
      await fireEvent.press(screen.getByTestId("category-row"));
      await fireEvent.press(await screen.findByTestId(`category-item-${catId("Ăn uống")}`));
      await fireEvent.press(screen.getByTestId("save-button"));
      await waitFor(() => expect(screen.getByTestId("screen-overview")).toBeTruthy());
      await expectSavedButHidden();
    } finally {
      global.fetch = original;
    }
  });

  it("long-pressing the QR tab does not open the entry menu", async () => {
    await renderRouter("./app", { initialUrl: "/" });
    await fireEvent(screen.getByTestId("tab-qr"), "longPress");
    expect(screen.queryByTestId("entry-menu-manual")).toBeNull();
  });
});
