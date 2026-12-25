import { fireEvent, render, screen, within } from "@testing-library/react-native";

import { ExchangeRateField } from "../ExchangeRateField";
import { tokensFor } from "@/theme/tokens";

let mockScheme: "light" | "dark" = "light";
jest.mock("@/theme/ThemeProvider", () => ({ useTheme: () => require("@/theme/tokens").tokensFor(mockScheme) }));

describe("ExchangeRateField (#972)", () => {
  it.each(["light", "dark"] as const)("keeps the đ inside the bordered box (%s)", async (scheme) => {
    mockScheme = scheme;
    await render(<ExchangeRateField currency="USD" value="26000" onChangeText={() => {}} />);
    const box = screen.getByText("đ").parent!;
    expect(box).toHaveStyle({ borderWidth: 1, borderColor: tokensFor(scheme).colors.border });
    expect(within(box).getByTestId("group-rate-input")).toBeTruthy();
  });

  it("passes submit and focus handlers through to the input", async () => {
    const onSubmitEditing = jest.fn();
    const onFocus = jest.fn();
    await render(
      <ExchangeRateField
        currency="USD"
        value=""
        onChangeText={() => {}}
        onSubmitEditing={onSubmitEditing}
        onFocus={onFocus}
      />,
    );
    await fireEvent(screen.getByTestId("group-rate-input"), "focus");
    await fireEvent(screen.getByTestId("group-rate-input"), "submitEditing");
    expect(onFocus).toHaveBeenCalled();
    expect(onSubmitEditing).toHaveBeenCalled();
  });
});
