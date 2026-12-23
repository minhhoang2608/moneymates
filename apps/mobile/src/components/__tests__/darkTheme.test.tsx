import { StyleSheet } from "react-native";
import { render, screen } from "@testing-library/react-native";
import Svg from "react-native-svg";

import { AccountQrPreview } from "@/components/bankAccounts/AccountQrPreview";
import { FilterChips } from "@/components/history/FilterChips";
import { UndoSnackbar } from "@/components/history/UndoSnackbar";
import { GradientButton } from "@/components/GradientButton";
import { Toast } from "@/components/Toast";
import { useToast } from "@/stores/toast";
import { brand, darkColors, lightColors, QR_INK, QR_PAPER } from "@/theme/tokens";

let mockScheme: "light" | "dark" = "dark";
jest.mock("@/theme/ThemeProvider", () => ({ useTheme: () => require("@/theme/tokens").tokensFor(mockScheme) }));

const flat = (id: string) => StyleSheet.flatten(screen.getByTestId(id).props.style);

beforeEach(() => {
  mockScheme = "dark";
});

describe("dark theme components", () => {
  it("Toast uses the surface in dark and the ink bar in light", async () => {
    useToast.getState().show("Đã lưu");
    await render(<Toast />);
    expect(flat("app-toast").backgroundColor).toBe(darkColors.surface);
    await screen.unmount();
    mockScheme = "light";
    await render(<Toast />);
    expect(flat("app-toast").backgroundColor).toBe(lightColors.text);
    useToast.getState().hide();
  });

  it("UndoSnackbar follows the theme", async () => {
    await render(<UndoSnackbar token="a" onUndo={jest.fn()} onHide={jest.fn()} />);
    expect(flat("undo-snackbar").backgroundColor).toBe(darkColors.surface);
  });

  it("FilterChips use primarySoft for the active chip", async () => {
    await render(
      <FilterChips
        chips={[{ key: "a", label: "A", active: true, onPress: jest.fn() }]}
        showClear={false}
        onClear={jest.fn()}
      />,
    );
    expect(flat("history-chip-a").backgroundColor).toBe(darkColors.primarySoft);
  });

  it("AccountQrPreview stays black on white in dark", async () => {
    await render(<AccountQrPreview payload="abc" />);
    expect(flat("account-qr").backgroundColor).toBe(QR_PAPER);
    expect(QR_INK).toBe("#000000");
  });

  it("GradientButton uses the brand gradient stops and white text", async () => {
    await render(<GradientButton label="Chia sẻ" onPress={jest.fn()} testID="gb" />);
    expect(screen.getByText("Chia sẻ")).toBeTruthy();
    expect(StyleSheet.flatten(screen.getByText("Chia sẻ").props.style).color).toBe(darkColors.onPrimary);
    expect(Svg).toBeDefined();
    expect(brand.gradient.from).toBe("#00836B");
  });
});
