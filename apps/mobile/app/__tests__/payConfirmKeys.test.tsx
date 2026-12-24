import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { Keyboard, Platform } from "react-native";
import { fireEvent, renderRouter, screen } from "expo-router/testing-library";

import qr from "../../e2e/fixtures/qr.json";
import { createTransactionRepository } from "@/db/repositories";
import type { AnyDb } from "@/db/seed";
import { openTestDb } from "@/db/testing/testDb";
import { seedGroup } from "@/testing/repoTestUtils";
import { scanResultToRoute } from "@/lib/vietqr/scanRoute";

jest.mock("@expo-google-fonts/inter", () => ({ useFonts: () => [true, null] }));
jest.mock("@/db/DatabaseProvider", () => ({
  DatabaseProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@/db/client", () => {
  const db = new Proxy({}, { get: (_t, key) => (global.__PAY_KEYS_DB__ as never)[key] });
  return { db };
});
const mockHandOff = jest.fn();
jest.mock("@/lib/payConfirm/handOffDeps", () => ({
  makeHandOff:
    () =>
    (...args: unknown[]) =>
      mockHandOff(...args),
}));

declare global {
  var __PAY_KEYS_DB__: object;
}

const urlFor = (text: string) => {
  const r = scanResultToRoute(text);
  if (!r.ok) throw new Error("expected ok");
  return `/pay-confirm?${new URLSearchParams(r.href.params).toString()}`;
};

beforeEach(async () => {
  jest.clearAllMocks();
  mockHandOff.mockResolvedValue({ opened: true });
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "mm-paykeys-")), "test.db");
  global.__PAY_KEYS_DB__ = openTestDb(file).db;
  await seedGroup(global.__PAY_KEYS_DB__ as never);
});
afterEach(() => jest.restoreAllMocks());

describe("pay-confirm keyboard keys", () => {
  it("AC1/AC2/AC6: amount shows Tiếp, note shows Hoàn tất, and no key pays or opens a bank app", async () => {
    const dismiss = jest.spyOn(Keyboard, "dismiss");
    await renderRouter("./app", { initialUrl: urlFor(qr.static) });
    const amount = await screen.findByTestId("pay-amount");
    const note = screen.getByTestId("pay-note");
    expect(amount.props.returnKeyType).toBe("next");
    expect(note.props.returnKeyType).toBe("done");
    expect(note.props.submitBehavior).toBe("blurAndSubmit");

    await fireEvent.changeText(amount, "55000");
    await fireEvent(amount, "submitEditing");
    await fireEvent(note, "submitEditing");

    expect(dismiss).toHaveBeenCalledTimes(1);
    expect(mockHandOff).not.toHaveBeenCalled();
    expect(await createTransactionRepository(global.__PAY_KEYS_DB__ as unknown as AnyDb).list()).toHaveLength(0);
    expect(screen.getByTestId("pay-submit")).toBeTruthy();
    expect(screen.queryByTestId("target-sheet")).toBeNull();
  });

  it("AC1/AC2: on iOS the amount gets the accessory bar, whose Tiếp moves on without paying", async () => {
    const original = Platform.OS;
    Platform.OS = "ios";
    try {
      await renderRouter("./app", { initialUrl: urlFor(qr.static) });
      const amount = await screen.findByTestId("pay-amount");
      expect(amount.props.inputAccessoryViewID).toBeTruthy();
      await fireEvent(amount, "focus");
      await fireEvent.press(await screen.findByTestId("keyboard-accessory-next"));
      expect(mockHandOff).not.toHaveBeenCalled();
    } finally {
      Platform.OS = original;
    }
  });
});
