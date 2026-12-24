import { fireEvent, render, screen, within } from "@testing-library/react-native";
import { Keyboard, StyleSheet } from "react-native";

import { mockKeyboard } from "@/testing/keyboard";
import { PAY_APPS } from "@/lib/payConfirm/apps";
import { AppPickerSheet, appSheetMaxHeight } from "../AppPickerSheet";

jest.mock("@/theme/ThemeProvider", () => ({ useTheme: () => require("@/theme/tokens").tokensFor("light") }));

const TPB_BIN = "970423";

const setup = async (over: Partial<React.ComponentProps<typeof AppPickerSheet>> = {}) => {
  const props = {
    enabled: ["tpb", "mb", "tcb"],
    qrBin: TPB_BIN,
    recentIds: ["mb"],
    lastUsedId: "tpb",
    selectedId: "tpb",
    catalogue: PAY_APPS,
    onSelect: jest.fn(),
    onManage: jest.fn(),
    onClose: jest.fn(),
    ...over,
  };
  await render(<AppPickerSheet {...props} />);
  return { props };
};

describe("AppPickerSheet", () => {
  it("AC2: QR bank first with its subtitle, recent next, tick on the selected app", async () => {
    await setup();
    const ids = screen.getAllByTestId(/^app-(?!badge-|sub-)/).map((n) => n.props.testID);
    expect(ids.slice(0, 3)).toEqual(["app-tpb", "app-mb", "app-tcb"]);
    expect(screen.getByTestId("app-sub-tpb")).toHaveTextContent("Ngân hàng trong mã QR · dùng lần trước");
    expect(screen.getByTestId("app-sub-mb")).toHaveTextContent("Dùng gần đây");
    expect(screen.queryByTestId("app-sub-tcb")).toBeNull();
    expect(screen.getByTestId("app-tpb").props.accessibilityState.selected).toBe(true);
    expect(screen.getByTestId("app-mb").props.accessibilityState.selected).toBe(false);
    expect(screen.getByText("✓")).toBeTruthy();
  });
  it("omits 'dùng lần trước' when the QR bank app was not the last used", async () => {
    await setup({ lastUsedId: "mb" });
    expect(screen.getByTestId("app-sub-tpb")).toHaveTextContent(/^Ngân hàng trong mã QR$/);
  });
  it("AC2: searching finds apps that are not enabled", async () => {
    await setup();
    expect(screen.queryByTestId("app-vcb")).toBeNull();
    await fireEvent.changeText(screen.getByTestId("pay-app-search"), "vietcom");
    expect(screen.getByTestId("app-vcb")).toBeTruthy();
  });
  it("AC2: shows an empty state when nothing matches", async () => {
    await setup();
    await fireEvent.changeText(screen.getByTestId("pay-app-search"), "zzzz");
    expect(screen.getByTestId("pay-app-empty")).toHaveTextContent("Không tìm thấy ngân hàng");
  });
  it("AC2: pressing a row selects it", async () => {
    const { props } = await setup();
    await fireEvent.press(screen.getByTestId("app-mb"));
    expect(props.onSelect).toHaveBeenCalledWith("mb");
  });
  it("AC3: the manage link calls onManage", async () => {
    const { props } = await setup();
    await fireEvent.press(screen.getByTestId("pay-app-manage"));
    expect(props.onManage).toHaveBeenCalledTimes(1);
  });
  it("caps the panel with a pixel maxHeight and lets the list shrink", async () => {
    await setup();
    expect(appSheetMaxHeight(800)).toBe(680);
    const panel = StyleSheet.flatten(screen.getByLabelText("Chọn app thanh toán").props.style);
    expect(typeof panel.maxHeight).toBe("number");
    const list = StyleSheet.flatten(screen.getByTestId("pay-app-list").props.style);
    expect(list).toMatchObject({ flexGrow: 0, flexShrink: 1 });
  });
  it("moves up with the keyboard and gets shorter instead of leaving the screen", async () => {
    const keyboard = mockKeyboard("android");
    await setup();
    await keyboard.show(300);
    const panel = screen.getByLabelText("Chọn app thanh toán");
    expect(StyleSheet.flatten(panel.props.style).flexShrink).toBe(1);
    expect(StyleSheet.flatten(screen.getByTestId("pay-app-sheet-layer").props.style).marginBottom).toBe(300);
    jest.restoreAllMocks();
  });
  it("typing 'vietcom' renders the Vietcombank row inside the list and selects it", async () => {
    const { props } = await setup();
    await fireEvent.changeText(screen.getByTestId("pay-app-search"), "vietcom");
    const row = within(screen.getByTestId("pay-app-list")).getByTestId("app-vcb");
    await fireEvent.press(row);
    expect(props.onSelect).toHaveBeenCalledWith("vcb");
  });
});

describe("AppPickerSheet search key", () => {
  it("AC3: Tìm closes the keyboard and keeps the results", async () => {
    const dismiss = jest.spyOn(Keyboard, "dismiss");
    const { props } = await setup();
    const input = screen.getByTestId("pay-app-search");
    expect(input.props.returnKeyType).toBe("search");
    expect(input.props.submitBehavior).toBe("blurAndSubmit");
    await fireEvent.changeText(input, "mb");
    await fireEvent(input, "submitEditing");
    expect(dismiss).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("app-mb")).toBeTruthy();
    expect(props.onSelect).not.toHaveBeenCalled();
  });
});
