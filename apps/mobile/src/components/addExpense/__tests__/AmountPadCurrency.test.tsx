import { fireEvent, render, screen } from "@testing-library/react-native";
import { useState } from "react";

import { currencyOf } from "@/lib/currency";

jest.mock("@/theme/ThemeProvider", () => ({ useTheme: () => require("@/theme/tokens").tokensFor("light") }));

import { AmountPad } from "../AmountPad";

function Pad({ code, start = "" }: { code: string; start?: string }) {
  const [text, setText] = useState(start);
  return <AmountPad text={text} onChange={setText} onDone={() => {}} available={500} currency={currencyOf(code)} />;
}
const press = async (k: string) => fireEvent.press(screen.getByTestId(`pad-key-${k}`));

describe("AmountPad in the group currency (#874 AC2)", () => {
  it("USD has a comma key instead of 000 and types 12,50", async () => {
    await render(<Pad code="USD" />);
    expect(screen.queryByTestId("pad-key-000")).toBeNull();
    for (const k of ["1", "2", "comma", "5", "0"]) await press(k);
    expect(screen.getByTestId("amount-pad-value").props.children).toBe("12,50 USD");
    await press("1"); // a third decimal is ignored
    expect(screen.getByTestId("amount-pad-value").props.children).toBe("12,50 USD");
  });

  it("JPY and VND have no comma key", async () => {
    await render(<Pad code="JPY" />);
    expect(screen.queryByTestId("pad-key-comma")).toBeNull();
    for (const k of ["1", "5", "0", "0"]) await press(k);
    expect(screen.getByTestId("amount-pad-value").props.children).toBe("1.500 JPY");
    expect(screen.queryByTestId("amount-suggestion-0")).toBeNull();
  });

  it("VND keeps thousands shorthand and the 000 key", async () => {
    await render(<Pad code="VND" />);
    expect(screen.queryByTestId("pad-key-comma")).toBeNull();
    await press("2");
    expect(screen.getByTestId("amount-pad-value").props.children).toBe("2.000đ");
    expect(screen.getByTestId("amount-suggestion-0")).toBeTruthy();
    await press("000");
    expect(screen.getByTestId("amount-pad-value").props.children).toBe("2.000đ");
  });
});
