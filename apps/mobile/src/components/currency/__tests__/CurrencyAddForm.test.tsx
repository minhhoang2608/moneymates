import { fireEvent, render, screen, within } from "@testing-library/react-native";

import { CurrencyAddForm } from "../CurrencyAddForm";

jest.mock("@/theme/ThemeProvider", () => ({
  useTheme: () => require("@/theme/tokens").tokensFor("light"),
}));

async function setup() {
  const onSubmit = jest.fn().mockResolvedValue(undefined);
  await render(<CurrencyAddForm initialCode="LAK" onSubmit={onSubmit} onClose={jest.fn()} />);
  return onSubmit;
}

describe("CurrencyAddForm", () => {
  it("Enter on the name field submits a valid form", async () => {
    const onSubmit = await setup();
    const name = screen.getByTestId("currency-add-name");
    await fireEvent.changeText(name, "Kíp Lào");
    await fireEvent(name, "submitEditing");
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith({ code: "LAK", name: "Kíp Lào", decimals: 0 });
  });

  it("Enter with an empty name does not submit", async () => {
    const onSubmit = await setup();
    await fireEvent(screen.getByTestId("currency-add-name"), "submitEditing");
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("keeps the fields and the submit button inside the scroll view", async () => {
    await setup();
    const scroll = screen.getByTestId("currency-add-scroll");
    expect(within(scroll).getByTestId("currency-add-submit")).toBeTruthy();
    expect(within(scroll).getByTestId("currency-add-name")).toBeTruthy();
  });
});
