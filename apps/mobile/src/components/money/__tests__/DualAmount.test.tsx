import { render, screen } from "@testing-library/react-native";

import { DualAmount } from "../DualAmount";

jest.mock("@/theme/ThemeProvider", () => ({ useTheme: () => require("@/theme/tokens").tokensFor("light") }));

describe("DualAmount (#878)", () => {
  it("AC1: 35,50 USD at 26.000đ shows the VND line", async () => {
    await render(<DualAmount amount={3550} currency="USD" rateX10000={260_000_000} testID="a" />);
    expect(screen.getByTestId("a").props.children).toBe("35,50 USD");
    expect(screen.getByTestId("a-vnd").props.children).toBe("≈ 923.000đ");
  });

  it("AC3: no ≈ line without a rate or for VND", async () => {
    await render(<DualAmount amount={3550} currency="USD" rateX10000={null} testID="a" />);
    expect(screen.queryByTestId("a-vnd")).toBeNull();
    await render(<DualAmount amount={50000} currency="VND" rateX10000={260_000_000} testID="b" />);
    expect(screen.queryByTestId("b-vnd")).toBeNull();
    expect(screen.getByTestId("b").props.children).toBe("50.000đ");
  });
});
