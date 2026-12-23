import { fireEvent, render, screen } from "@testing-library/react-native";

import { SettlementRow } from "@/components/group/SettlementRow";
import type { SummaryItemView } from "@/lib/group/summaryView";
import { darkColors, lightColors, type ThemeScheme } from "@/theme/tokens";

let mockScheme: ThemeScheme = "light";
jest.mock("@/theme/ThemeProvider", () => ({ useTheme: () => require("@/theme/tokens").tokensFor(mockScheme) }));

const cleared: SummaryItemView = {
  memberId: "an",
  label: "An trả Tôi 150.000đ",
  amount: 0,
  hasQr: false,
  name: "An",
  iPay: false,
  fullyPaid: true,
  paidCaption: "Đã trả 22/12",
  lastPaymentId: "p1",
};
const partly: SummaryItemView = {
  ...cleared,
  label: "An trả Tôi 50.000đ",
  amount: 50000,
  hasQr: true,
  fullyPaid: false,
  paidCaption: "Đã trả 100.000đ",
};

describe.each([
  ["light", lightColors],
  ["dark", darkColors],
] as const)("SettlementRow in the %s theme", (scheme, colors) => {
  beforeEach(() => {
    mockScheme = scheme;
  });
  const row = async (item: SummaryItemView) => {
    const onUndo = jest.fn();
    await render(<SettlementRow item={item} last={false} onQr={jest.fn()} onMarkPaid={jest.fn()} onUndo={onUndo} />);
    return onUndo;
  };

  it("strikes a cleared row through and offers only Hoàn tác", async () => {
    const onUndo = await row(cleared);
    expect(screen.getByText(cleared.label)).toHaveStyle({
      color: colors.textMuted,
      textDecorationLine: "line-through",
    });
    expect(screen.getByText("Đã trả 22/12")).toHaveStyle({ color: colors.primary });
    expect(screen.queryByTestId("qr-an")).toBeNull();
    expect(screen.queryByTestId("mark-paid-an")).toBeNull();
    await fireEvent.press(screen.getByTestId("undo-paid-an"));
    expect(onUndo).toHaveBeenCalledWith("p1");
  });

  it("shows a partly paid row with QR, Đã trả and Hoàn tác on theme tokens", async () => {
    await row(partly);
    expect(screen.getByText(partly.label)).toHaveStyle({ color: colors.text });
    expect(screen.getByTestId("qr-an")).toHaveStyle({ backgroundColor: colors.primarySoft });
    expect(screen.getByTestId("mark-paid-an")).toHaveStyle({ borderColor: colors.border });
    expect(screen.getByText("Đã trả 100.000đ")).toBeTruthy();
    expect(screen.getByTestId("undo-paid-an")).toBeTruthy();
  });
});
