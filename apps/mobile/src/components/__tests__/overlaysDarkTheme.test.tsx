import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { StyleSheet } from "react-native";

import { CategoryEditSheet } from "@/components/category/CategoryEditSheet";
import { MemberExpensesSheet } from "@/components/group/MemberExpensesSheet";
import { MatePopup } from "@/components/mate/MatePopup";
import { MateRobot } from "@/components/mate/MateRobot";
import { AppPickerSheet } from "@/components/payConfirm/AppPickerSheet";
import { ReceiptSheet } from "@/components/receipt/ReceiptSheet";
import { TargetPickerSheet } from "@/components/target/TargetPickerSheet";
import { RepositoriesProvider } from "@/db/RepositoriesProvider";
import type { AnyDb } from "@/db/seed";
import { openTestDb } from "@/db/testing/testDb";
import { grp, NOW } from "@/lib/target/testFixtures";
import { useMate } from "@/stores/mate";
import { useReceiptSheet, type ReceiptSheetState } from "@/stores/receiptSheet";
import { useThemeStore } from "@/stores/theme";
import { seedGroup } from "@/testing/repoTestUtils";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { brand, darkColors, tokensFor, type ThemeScheme } from "@/theme/tokens";

jest.mock("@/db/client", () => ({ db: {} }));
jest.mock("@/lib/network/useIsOnline", () => ({ useIsOnline: () => true }));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock("expo-router", () => ({
  router: { push: jest.fn() },
  useRouter: () => ({ push: jest.fn(), back: jest.fn() }),
}));
jest.mock("react-native-svg", () => {
  const React = require("react");
  const { View } = require("react-native");
  const box = ({ children }: { children?: React.ReactNode }) => <View>{children}</View>;
  return {
    __esModule: true,
    default: box,
    Circle: box,
    Defs: box,
    LinearGradient: (props: object) => <View testID="svg-gradient" {...props} />,
    Path: box,
    Rect: box,
    Stop: (props: { stopColor: string }) => <View testID="svg-stop" {...props} />,
  };
});

const SCHEMES: ThemeScheme[] = ["light", "dark"];
const BRAND_STOPS = [brand.gradient.from, brand.gradient.to];

const styleOf = (id: string) => StyleSheet.flatten(screen.getByTestId(id).props.style);
const colorOf = (text: string) => StyleSheet.flatten(screen.getByText(text).props.style).color;
const hidden = { includeHiddenElements: true };
const stopsIn = (id: string) =>
  within(screen.getByTestId(id, hidden))
    .queryAllByTestId("svg-stop", hidden)
    .map((n) => n.props.stopColor);

let db: AnyDb;

/** Renders inside the app's real theme provider, not a mocked `useTheme`. */
async function renderThemed(ui: ReactElement, scheme: ThemeScheme = "dark") {
  useThemeStore.setState({ preference: scheme, hydrated: true });
  await render(
    <RepositoriesProvider db={db}>
      <ThemeProvider>{ui}</ThemeProvider>
    </RepositoriesProvider>,
  );
}

function expectGradientButton(id: string, label: string, scheme: ThemeScheme) {
  expect(stopsIn(id)).toEqual(BRAND_STOPS);
  // Top-left to bottom-right: the 135° of the design token.
  expect(within(screen.getByTestId(id)).getByTestId("svg-gradient", hidden).props).toMatchObject({
    x1: "0",
    y1: "0",
    x2: "1",
    y2: "1",
  });
  expect(styleOf(id)).toMatchObject({ height: 52, borderRadius: 14 });
  expect(styleOf(id).backgroundColor).toBeUndefined();
  expect(colorOf(label)).toBe(tokensFor(scheme).colors.onPrimary);
}

const receipt = {
  draft: {
    uri: "file:///receipt.jpg",
    amount: 55000,
    recipient: "QUAN PHO HOA",
    note: "PHO HOA BAN 12",
    occurredAt: "2026-12-24T05:03:00.000Z",
    categoryId: "none",
  },
  parsed: {
    bankName: "TPBank",
    recipient: "QUAN PHO HOA",
    accountNumber: "0123456789",
    message: "PHO HOA BAN 12",
  },
  issuer: null,
} as unknown as ReceiptSheetState;

beforeEach(() => {
  db = openTestDb().db as unknown as AnyDb;
  useReceiptSheet.setState({ current: null });
});
afterEach(() => useThemeStore.setState({ preference: "auto", hydrated: false }));

describe("#596 ReceiptSheet", () => {
  async function open(scheme: ThemeScheme) {
    await renderThemed(<ReceiptSheet />, scheme);
    await act(async () => useReceiptSheet.setState({ current: receipt }));
    await screen.findByTestId("receipt-save");
  }

  it.each(SCHEMES)("Ghi vào nhóm uses the brand gradient (%s)", async (scheme) => {
    await seedGroup(db);
    await open(scheme);
    await screen.findByText("Ghi vào nhóm");
    expectGradientButton("receipt-save", "Ghi vào nhóm", scheme);
  });

  it.each(SCHEMES)("the header shows the receipt drawing with a gradient line (%s)", async (scheme) => {
    await open(scheme);
    const { colors } = tokensFor(scheme);
    expect(stopsIn("receipt-thumb")).toEqual(BRAND_STOPS);
    expect(StyleSheet.flatten(screen.getByTestId("receipt-thumb", hidden).props.style)).toMatchObject({
      width: 52,
      height: 68,
      borderRadius: 8,
      borderColor: colors.border,
      backgroundColor: colors.background,
    });
    expect(colorOf("Biên lai chuyển khoản")).toBe(colors.text);
  });

  it("without a group the button is off: neutral, no gradient, and a tap does nothing", async () => {
    await open("dark");
    const button = screen.getByTestId("receipt-save");
    expect(button).toHaveTextContent("Chọn nhóm để tiếp tục");
    expect(button.props.accessibilityState).toEqual({ disabled: true });
    expect(stopsIn("receipt-save")).toEqual([]);
    expect(styleOf("receipt-save").backgroundColor).toBe(darkColors.neutral);
    await fireEvent.press(button);
    expect(useReceiptSheet.getState().current).not.toBeNull();
  });
});

describe("#596 CategoryEditSheet", () => {
  it.each(SCHEMES)("Lưu uses the brand gradient and saves (%s)", async (scheme) => {
    const onSave = jest.fn().mockResolvedValue(undefined);
    await renderThemed(
      <CategoryEditSheet item={null} onSave={onSave} onDelete={jest.fn()} onClose={jest.fn()} />,
      scheme,
    );
    const { colors } = tokensFor(scheme);
    expect(styleOf("category-sheet").backgroundColor).toBe(colors.surface);
    expect(styleOf("category-name-input")).toMatchObject({ color: colors.text, borderColor: colors.border });
    expectGradientButton("category-save", "Lưu", scheme);

    await fireEvent.changeText(screen.getByTestId("category-name-input"), "Cà phê");
    await fireEvent.press(screen.getByTestId("category-save"));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ name: "Cà phê" })));
  });
});

describe("#596 Mate", () => {
  afterEach(() => useMate.getState().reset());

  it("the robot uses the Mate gradient", async () => {
    await renderThemed(<MateRobot size={40} active={false} />);
    expect(screen.getAllByTestId("svg-stop", hidden).map((n) => n.props.stopColor)).toEqual([
      brand.mateGradient.from,
      brand.mateGradient.to,
    ]);
  });

  it.each(SCHEMES)("the popup header, micro and Gửi use the brand gradient (%s)", async (scheme) => {
    await renderThemed(<MatePopup />, scheme);
    await act(async () => useMate.getState().openPopup());
    expect(stopsIn("mate-header")).toEqual(expect.arrayContaining(BRAND_STOPS));
    expect(stopsIn("mate-mic")).toEqual(BRAND_STOPS);
    await fireEvent.changeText(screen.getByTestId("mate-input"), "ăn phở 50k");
    expect(stopsIn("mate-send")).toEqual(BRAND_STOPS);
  });
});

describe("#596 sheets with no primary button use the dark tokens", () => {
  it("TargetPickerSheet", async () => {
    await renderThemed(
      <TargetPickerSheet
        visible
        groups={[grp("dalat", "Đà Lạt 12/2026")]}
        lastUsedByGroup={new Map()}
        now={NOW}
        selected={{ kind: "group", groupId: "dalat" } as never}
        onSelect={jest.fn()}
        onClose={jest.fn()}
      />,
    );
    expect(styleOf("target-sheet")).toMatchObject({
      backgroundColor: darkColors.surface,
      borderColor: darkColors.border,
    });
    expect(styleOf("target-search").color).toBe(darkColors.text);
    expect(colorOf("Đà Lạt 12/2026")).toBe(darkColors.text);
    expect(colorOf("✓")).toBe(darkColors.primary);
    expect(screen.queryAllByTestId("svg-stop", hidden)).toEqual([]);
  });

  it("AppPickerSheet", async () => {
    await renderThemed(
      <AppPickerSheet
        enabled={["tpb", "mb"]}
        qrBin="970423"
        recentIds={[]}
        selectedId="tpb"
        onSelect={jest.fn()}
        onManage={jest.fn()}
        onClose={jest.fn()}
      />,
    );
    expect(styleOf("pay-app-search")).toMatchObject({
      color: darkColors.text,
      backgroundColor: darkColors.background,
      borderColor: darkColors.border,
    });
    expect(styleOf("app-tpb").backgroundColor).toBe(darkColors.primarySoft);
    expect(styleOf("pay-app-list").borderColor).toBe(darkColors.divider);
    expect(colorOf("✓")).toBe(darkColors.primary);
    expect(screen.queryAllByTestId("svg-stop", hidden)).toEqual([]);
  });

  it("MemberExpensesSheet", async () => {
    await renderThemed(
      <MemberExpensesSheet visible name="An" expenses={[]} categoryNames={new Map()} onClose={jest.fn()} />,
    );
    expect(styleOf("member-expenses-sheet")).toMatchObject({
      backgroundColor: darkColors.surface,
      borderColor: darkColors.border,
    });
    expect(typeof StyleSheet.flatten(screen.getByTestId("member-expenses-sheet").props.style).maxHeight).toBe("number");
    expect(colorOf("Đóng")).toBe(darkColors.primary);
    expect(screen.queryAllByTestId("svg-stop", hidden)).toEqual([]);
  });
});
