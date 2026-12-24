import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import { StyleSheet } from "react-native";

import { CustomCurrencyError } from "@/lib/currency/errors";
import { tokensFor } from "@/theme/tokens";

import { CurrencyEditForm } from "../CurrencyEditForm";

jest.mock("@/theme/ThemeProvider", () => ({
  useTheme: () => require("@/theme/tokens").tokensFor("light"),
}));

const row = { id: "x1", code: "LAK", name: "Kíp Lào", decimals: 0 } as never;

async function setup(usage = { count: 0, firstGroupName: null as string | null }, over = {}) {
  const props = {
    onSave: jest.fn().mockResolvedValue(undefined),
    onDelete: jest.fn().mockResolvedValue(undefined),
    onClose: jest.fn(),
    ...over,
  };
  await render(<CurrencyEditForm row={row} usage={usage} {...props} />);
  return props;
}

describe("CurrencyEditForm", () => {
  it("unused: editable fields, delete asks to confirm", async () => {
    const p = await setup();
    expect(screen.getByTestId("currency-edit-code").props.editable).toBe(true);
    expect(screen.getByText("Chưa nhóm nào dùng nên sửa và xoá được.")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("currency-edit-delete"));
    expect(await screen.findByText("Xoá loại tiền này?")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("currency-delete-confirm-cancel"));
    expect(p.onDelete).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId("currency-edit-delete"));
    await fireEvent.press(await screen.findByTestId("currency-delete-confirm-confirm"));
    await waitFor(() => expect(p.onDelete).toHaveBeenCalled());
  });

  it("unused: saves the full patch and shows a duplicate error", async () => {
    const p = await setup(undefined, {
      onSave: jest.fn().mockRejectedValue(new CustomCurrencyError("duplicate")),
    });
    await fireEvent.changeText(screen.getByTestId("currency-edit-name"), "Kip");
    await fireEvent.press(screen.getByTestId("currency-edit-decimals-2"));
    await fireEvent.press(screen.getByTestId("currency-edit-save"));
    await waitFor(() => expect(p.onSave).toHaveBeenCalledWith({ code: "LAK", name: "Kip", decimals: 2 }));
    expect(await screen.findByText("Loại tiền này đã có.")).toBeTruthy();
  });

  it("locked: name only, no delete, usage line", async () => {
    const p = await setup({ count: 1, firstGroupName: "Viêng Chăn" });
    expect(screen.getByTestId("currency-edit-code").props.editable).toBe(false);
    expect(screen.getByTestId("currency-edit-decimals-2").props.accessibilityState.disabled).toBe(true);
    expect(screen.queryByTestId("currency-edit-delete")).toBeNull();
    expect(screen.getByText("Đang dùng ở nhóm Viêng Chăn nên chỉ sửa được tên, không xoá được.")).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId("currency-edit-name"), "Kip");
    await fireEvent.press(screen.getByTestId("currency-edit-save"));
    await waitFor(() => expect(p.onSave).toHaveBeenCalledWith({ name: "Kip" }));
  });

  it("locked with several groups shows the number", async () => {
    await setup({ count: 2, firstGroupName: "A" });
    expect(screen.getByText("Đang dùng ở 2 nhóm nên chỉ sửa được tên, không xoá được.")).toBeTruthy();
  });

  const flat = (id: string) => StyleSheet.flatten(screen.getByTestId(id).props.style) ?? {};
  const light = tokensFor("light").colors;

  it("styles inputs, labels and segments like the design", async () => {
    await setup();
    for (const id of ["currency-edit-code", "currency-edit-name"]) {
      expect(flat(id)).toMatchObject({
        height: 48,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: light.border,
        backgroundColor: light.surface,
        fontSize: 15,
      });
    }
    expect(flat("currency-edit-code").backgroundColor).not.toBe("#F1F3F5");
    const label = StyleSheet.flatten(screen.getByText("Tên").props.style);
    expect(label).toMatchObject({ fontSize: 13, color: light.textMuted, fontFamily: "Inter_400Regular" });
    expect(flat("currency-edit-decimals-0").minHeight).toBeGreaterThanOrEqual(44);
    expect(flat("currency-edit-decimals-0")).toMatchObject({
      shadowOpacity: 0.1,
      shadowOffset: { width: 0, height: 1 },
    });
    expect(flat("currency-edit-decimals-2").shadowOpacity).toBeUndefined();
  });

  it("locked: muted filled code field, no opacity fade, no shadow", async () => {
    await setup({ count: 1, firstGroupName: "A" });
    expect(flat("currency-edit-code")).toMatchObject({ backgroundColor: "#F1F3F5", color: light.textMuted });
    expect(flat("currency-edit-code").opacity ?? 1).toBe(1);
    for (const id of ["currency-edit-decimals-0", "currency-edit-decimals-2"]) {
      expect(flat(id).opacity ?? 1).toBe(1);
    }
    expect(flat("currency-edit-decimals-0")).toMatchObject({ backgroundColor: light.surface, shadowOpacity: 0 });
  });
});
