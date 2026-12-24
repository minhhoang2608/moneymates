import { fireEvent, render, screen, within } from "@testing-library/react-native";

import { StyleSheet } from "react-native";

import { tokensFor } from "@/theme/tokens";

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

  it("styles inputs, labels and segments like the design", async () => {
    await setup();
    const flat = (id: string) => StyleSheet.flatten(screen.getByTestId(id).props.style) ?? {};
    const light = tokensFor("light").colors;
    for (const id of ["currency-add-code", "currency-add-name"]) {
      expect(flat(id)).toMatchObject({
        height: 48,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: light.border,
        backgroundColor: light.surface,
        fontSize: 15,
      });
    }
    const label = StyleSheet.flatten(screen.getByText("Tên").props.style);
    expect(label).toMatchObject({ fontSize: 13, color: light.textMuted, fontFamily: "Inter_400Regular" });
    expect(flat("currency-decimals-0").minHeight).toBeGreaterThanOrEqual(44);
    expect(flat("currency-decimals-0")).toMatchObject({ shadowOpacity: 0.1, shadowOffset: { width: 0, height: 1 } });
    expect(flat("currency-decimals-2").shadowOpacity).toBeUndefined();
  });
});
