import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import { ConfirmPopup } from "@/components/ConfirmPopup";
import { tokensFor } from "@/theme/tokens";

let mockScheme: "light" | "dark" = "light";
jest.mock("@/theme/ThemeProvider", () => ({
  useTheme: () => require("@/theme/tokens").tokensFor(mockScheme),
}));

async function setup(onConfirm = jest.fn(), onCancel = jest.fn()) {
  await render(
    <ConfirmPopup
      visible
      title="Xoá nhóm?"
      itemName="Đà Lạt"
      message="Các khoản chi sẽ bị ẩn."
      onConfirm={onConfirm}
      onCancel={onCancel}
    />,
  );
  return { onConfirm, onCancel };
}

describe("ConfirmPopup", () => {
  it("shows the title, item and message", async () => {
    await setup();
    expect(screen.getByText("Xoá nhóm?")).toBeTruthy();
    expect(screen.getByText("Đà Lạt")).toBeTruthy();
    expect(screen.getByText("Các khoản chi sẽ bị ẩn.")).toBeTruthy();
  });

  it("renders amount and warning only when given", async () => {
    await setup();
    expect(screen.queryByTestId("confirm-popup-amount")).toBeNull();
    expect(screen.queryByTestId("confirm-popup-warning")).toBeNull();
    await screen.unmount();
    await render(
      <ConfirmPopup
        visible
        title="Xoá khoản chi này?"
        itemName="Cà phê"
        amount="120.000đ"
        warning={["An đã trả bạn 150.000đ."]}
        message="m"
        onConfirm={jest.fn()}
        onCancel={jest.fn()}
      />,
    );
    expect(screen.getByTestId("confirm-popup-amount").props.children).toBe("120.000đ");
    expect(screen.getByText("An đã trả bạn 150.000đ.")).toBeTruthy();
  });

  it("cancel calls only onCancel", async () => {
    const { onConfirm, onCancel } = await setup();
    await fireEvent.press(screen.getByTestId("confirm-popup-cancel"));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("uses the dark surface", async () => {
    mockScheme = "dark";
    await setup();
    const card = (await screen.findByText("Xoá nhóm?", { includeHiddenElements: true })).parent!;
    expect(JSON.stringify(card.props.style)).toContain(tokensFor("dark").colors.surface);
    mockScheme = "light";
  });

  it("the confirm button is red by default and has the brand gradient with the primary tone", async () => {
    const confirmStyle = () => StyleSheet.flatten(screen.getByTestId("confirm-popup-confirm").props.style);
    await setup();
    expect(confirmStyle().backgroundColor).toBe(tokensFor("light").colors.dangerFill);
    await screen.unmount();
    const onConfirm = jest.fn();
    await render(
      <ConfirmPopup
        visible
        tone="primary"
        title="Lưu thay đổi này?"
        itemName="Cà phê"
        message="m"
        confirmLabel="Lưu lại"
        onConfirm={onConfirm}
        onCancel={jest.fn()}
      />,
    );
    expect(confirmStyle()).toMatchObject({ flex: 1, height: 48 });
    expect(confirmStyle().backgroundColor).toBeUndefined();
    await fireEvent.press(screen.getByText("Lưu lại"));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("confirm runs once even when tapped twice", async () => {
    let release: () => void = () => {};
    const onConfirm = jest.fn(() => new Promise<void>((r) => (release = r)));
    await setup(onConfirm);
    const btn = screen.getByTestId("confirm-popup-confirm");
    void fireEvent.press(btn);
    void fireEvent.press(btn);
    expect(onConfirm).toHaveBeenCalledTimes(1);
    await act(async () => release());
  });
});
