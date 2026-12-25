import { StyleSheet } from "react-native";
import { act, fireEvent, render, screen } from "@testing-library/react-native";

import { PartialPaySheet, type PartialPayTarget } from "@/components/group/PartialPaySheet";
import { darkColors, lightColors, type ThemeScheme } from "@/theme/tokens";

let mockScheme: ThemeScheme = "light";
jest.mock("@/theme/ThemeProvider", () => ({ useTheme: () => require("@/theme/tokens").tokensFor(mockScheme) }));

const binh: PartialPayTarget = { memberId: "b", name: "Bình", iPay: false, remaining: 550000 };

async function open(target: PartialPayTarget = binh) {
  const onSave = jest.fn();
  await render(<PartialPaySheet visible target={target} onClose={jest.fn()} onSave={onSave} />);
  return { onSave };
}
const input = () => screen.getByTestId("partial-pay-input");
const text = (id: string) => screen.getByTestId(id).props.children;
const flat = (id: string) => StyleSheet.flatten(screen.getByTestId(id).props.style);

beforeEach(() => {
  mockScheme = "light";
});

describe("PartialPaySheet original line (#882)", () => {
  it("shows the original amount under Đang còn when set, nothing otherwise", async () => {
    await open({ ...binh, remaining: 923000, original: "35,50 USD" });
    expect(text("partial-pay-original")).toBe("35,50 USD");
  });
  it("has no small line without original", async () => {
    await open();
    expect(screen.queryByTestId("partial-pay-original")).toBeNull();
  });
});

describe("PartialPaySheet", () => {
  it("AC1: opens prefilled with the full remaining amount and the quick amounts", async () => {
    const { onSave } = await open();
    expect(text("partial-pay-title")).toBe("Bình đã trả bao nhiêu?");
    expect(text("partial-pay-left")).toBe("Đang còn 550.000đ");
    expect(input().props.value).toBe("550.000đ");
    expect(screen.getByText("Trả đủ 550.000đ")).toBeTruthy();
    expect(screen.getByText("Sau lần này Bình còn")).toBeTruthy();
    expect(text("partial-pay-after")).toBe("0đ");
    await fireEvent.press(screen.getByTestId("partial-pay-half"));
    expect(input().props.value).toBe("275.000đ");
    expect(text("partial-pay-after")).toBe("275.000đ");
    await fireEvent.press(screen.getByTestId("partial-pay-full"));
    expect(text("partial-pay-after")).toBe("0đ");
    await fireEvent.press(screen.getByTestId("partial-pay-save"));
    expect(onSave).toHaveBeenCalledWith(binh, 550000);
  });

  it("updates what remains while typing and saves the integer amount once", async () => {
    const { onSave } = await open();
    await fireEvent.changeText(input(), "300k");
    expect(text("partial-pay-after")).toBe("250.000đ");
    expect(screen.getByText("Ghi nhận 300.000đ")).toBeTruthy();
    await fireEvent(input(), "blur");
    expect(input().props.value).toBe("300.000đ");
    await fireEvent.press(screen.getByTestId("partial-pay-save"));
    await fireEvent.press(screen.getByTestId("partial-pay-save"));
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenCalledWith(binh, 300000);
  });

  it.each([
    ["300000", "Không được quá số còn lại 250.000đ."],
    ["0", "Số tiền phải lớn hơn 0đ."],
    ["-5000", "Số tiền phải lớn hơn 0đ."],
    ["", "Nhập số tiền, ví dụ 300k hoặc 300.000."],
  ])("AC3: '%s' cannot be saved and says why", async (typed, reason) => {
    const { onSave } = await open({ ...binh, remaining: 250000 });
    expect(screen.queryByTestId("partial-pay-error")).toBeNull();
    await fireEvent.changeText(input(), typed);
    expect(text("partial-pay-error")).toBe(reason);
    expect(screen.getByTestId("partial-pay-save").props.accessibilityState.disabled).toBe(true);
    expect(text("partial-pay-after")).toBe("250.000đ");
    await fireEvent.press(screen.getByTestId("partial-pay-save"));
    expect(onSave).not.toHaveBeenCalled();
  });

  it("names me as the payer when I pay the member", async () => {
    await open({ ...binh, name: "An", iPay: true, remaining: 100000 });
    expect(text("partial-pay-title")).toBe("Tôi đã trả An bao nhiêu?");
    expect(screen.getByText("Sau lần này Tôi còn")).toBeTruthy();
  });

  it("has no half button when half would be 0đ", async () => {
    await open({ ...binh, remaining: 1 });
    expect(screen.queryByTestId("partial-pay-half")).toBeNull();
  });

  it.each([
    ["light", lightColors],
    ["dark", darkColors],
  ] as const)("AC6: uses the %s tokens", async (scheme, colors) => {
    mockScheme = scheme;
    await open();
    expect(flat("partial-pay-sheet").backgroundColor).toBe(colors.surface);
    expect(flat("partial-pay-title").color).toBe(colors.text);
    expect(flat("partial-pay-input")).toMatchObject({ borderColor: colors.primary, color: colors.text });
    await fireEvent.changeText(input(), "0");
    expect(flat("partial-pay-input").borderColor).toBe(colors.danger);
    expect(flat("partial-pay-error").color).toBe(colors.danger);
  });

  it("#850: the Hoàn tất key saves a valid amount once, and shows the error otherwise", async () => {
    const { onSave } = await open();
    expect(input().props.returnKeyType).toBe("done");
    await fireEvent.changeText(input(), "300k");
    await fireEvent(input(), "submitEditing");
    await fireEvent.press(screen.getByTestId("partial-pay-save"));
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenCalledWith(binh, 300000);
  });

  it("#850: the key does not save an amount above what remains", async () => {
    const { onSave } = await open();
    await fireEvent.changeText(input(), "900000");
    await fireEvent(input(), "submitEditing");
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByTestId("partial-pay-error")).toBeTruthy();
  });

  it("#850: the key and the button in one tick save once", async () => {
    const { onSave } = await open();
    await fireEvent.changeText(input(), "300k");
    await act(async () => {
      fireEvent(input(), "submitEditing");
      fireEvent.press(screen.getByTestId("partial-pay-save"));
    });
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenCalledWith(binh, 300000);
  });

  it("#850: the key with an empty amount saves nothing", async () => {
    const { onSave } = await open();
    await fireEvent.changeText(input(), "");
    await fireEvent(input(), "submitEditing");
    expect(onSave).not.toHaveBeenCalled();
  });
});
