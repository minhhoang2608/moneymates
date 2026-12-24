import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import { ConfirmPopup, splitWarning } from "@/components/ConfirmPopup";
import { fontFamily } from "@/theme";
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

  describe("bold consequence in the warning", () => {
    const H = { includeHiddenElements: true };
    beforeEach(async () => {
      await act(async () => {});
    });
    const del = "An đã trả bạn 150.000đ. Sau khi xoá, bạn sẽ cần trả lại An 600.000đ.";
    const edit = "An đã trả bạn 150.000đ. Sau khi sửa, An sẽ cần trả bạn thêm 650.000đ.";
    const renderWarning = (w: string) =>
      render(<ConfirmPopup visible title="t" warning={[w]} onConfirm={jest.fn()} onCancel={jest.fn()} />);
    const style = (id: string) => StyleSheet.flatten(screen.getByTestId(id, H).props.style);

    it.each([
      [del, "bạn sẽ cần trả lại An 600.000đ"],
      [edit, "An sẽ cần trả bạn thêm 650.000đ"],
    ])("bolds only the consequence of %s", async (w, strong) => {
      await renderWarning(w);
      const el = screen.getByTestId("confirm-popup-warning-strong", H);
      expect(el.props.children).toBe(strong);
      expect(style("confirm-popup-warning-strong").fontFamily).toBe(fontFamily.semibold);
      expect(screen.getByText(w, H)).toBeTruthy();
      expect(StyleSheet.flatten(el.parent!.props.style).fontFamily).toBe(fontFamily.regular);
    });

    it("keeps the parent colour in the dark theme", async () => {
      mockScheme = "dark";
      await renderWarning(del);
      expect(style("confirm-popup-warning-strong").color).toBeUndefined();
      const parent = screen.getByTestId("confirm-popup-warning-strong", H).parent!;
      expect(StyleSheet.flatten(parent.props.style).color).toBe(tokensFor("dark").colors.warningText);
      mockScheme = "light";
    });

    it("has no bold span without 'Sau khi …'", async () => {
      await renderWarning("An đã trả bạn 150.000đ.");
      expect(screen.queryByTestId("confirm-popup-warning-strong", H)).toBeNull();
    });

    it("splitWarning splits with and without the trailing period", () => {
      expect(splitWarning("Sau khi xoá, a b.")).toEqual({ lead: "Sau khi xoá, ", strong: "a b", tail: "." });
      expect(splitWarning("Sau khi sửa, a b")).toEqual({ lead: "Sau khi sửa, ", strong: "a b", tail: "" });
      expect(splitWarning("An đã trả bạn.")).toBeNull();
    });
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
