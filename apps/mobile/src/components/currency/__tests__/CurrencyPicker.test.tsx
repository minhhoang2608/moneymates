import { fireEvent, render, screen } from "@testing-library/react-native";
import { BUILT_IN_CURRENCIES } from "@/lib/currency";

import { BUILT_IN_CURRENCIES } from "@/lib/currency";

import { CurrencyPicker } from "../CurrencyPicker";

let mockScheme: "light" | "dark" = "light";
jest.mock("@/theme/ThemeProvider", () => ({
  useTheme: () => require("@/theme/tokens").tokensFor(mockScheme),
}));

async function setup(over: Partial<React.ComponentProps<typeof CurrencyPicker>> = {}) {
  const onSelect = jest.fn();
  await render(
    <CurrencyPicker
      visible
      title="Tiền tệ của nhóm"
      selected="VND"
      defaultCode="EUR"
      onSelect={onSelect}
      onClose={() => {}}
      {...over}
    />,
  );
  return onSelect;
}
const optionIds = () => screen.queryAllByTestId(/^currency-option-/).map((n) => n.props.testID);

describe("CurrencyPicker", () => {
  afterEach(() => {
    mockScheme = "light";
  });

  it("renders under the dark theme", async () => {
    mockScheme = "dark";
    await setup();
    expect(optionIds()).toHaveLength(BUILT_IN_CURRENCIES.length);
  });

  it("shows the default section and every catalog row for an empty query", async () => {
    await setup();
    expect(screen.getByText("Mặc định trong Cài đặt")).toBeTruthy();
    expect(screen.getByTestId("currency-default-EUR")).toBeTruthy();
    expect(screen.getByText("Tất cả")).toBeTruthy();
    expect(optionIds()).toHaveLength(BUILT_IN_CURRENCIES.length);
    expect(screen.queryByText("Thêm loại tiền khác")).toBeNull();
  });

  it("ranks USD first for 'USD' and for 'đô', and filters others out", async () => {
    await setup();
    await fireEvent.changeText(screen.getByTestId("currency-search"), "USD");
    expect(optionIds()[0]).toBe("currency-option-USD");
    await fireEvent.changeText(screen.getByTestId("currency-search"), "đô");
    expect(optionIds()[0]).toBe("currency-option-USD");
    expect(optionIds()).not.toContain("currency-option-EUR");
    expect(optionIds()).not.toContain("currency-option-JPY");
    expect(screen.queryByText("Mặc định trong Cài đặt")).toBeNull();
  });

  it("shows no rows when nothing matches", async () => {
    await setup();
    await fireEvent.changeText(screen.getByTestId("currency-search"), "zzzz");
    expect(optionIds()).toHaveLength(0);
  });

  it("calls onSelect with the code and marks the selected row", async () => {
    const onSelect = await setup({ selected: "USD" });
    expect(screen.getByTestId("currency-option-USD").props.accessibilityState).toMatchObject({ selected: true });
    expect(screen.getByTestId("currency-option-EUR").props.accessibilityState).toMatchObject({ selected: false });
    await fireEvent.press(screen.getByTestId("currency-option-JPY"));
    expect(onSelect).toHaveBeenCalledWith("JPY");
  });
});
