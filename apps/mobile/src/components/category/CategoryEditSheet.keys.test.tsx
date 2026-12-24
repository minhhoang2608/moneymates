import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { Keyboard } from "react-native";

import { CategoryEditSheet } from "@/components/category/CategoryEditSheet";
import { vi } from "@/i18n/vi";

jest.mock("@/theme/ThemeProvider", () => ({ useTheme: () => require("@/theme/tokens").tokensFor("light") }));

async function setup(
  item: Parameters<typeof CategoryEditSheet>[0]["item"] = null,
  onSave = jest.fn().mockResolvedValue(undefined),
) {
  await render(<CategoryEditSheet item={item} onSave={onSave} onDelete={jest.fn()} onClose={jest.fn()} />);
  return onSave;
}

describe("CategoryEditSheet keyboard keys", () => {
  beforeEach(() => jest.spyOn(Keyboard, "dismiss").mockImplementation(() => undefined));
  afterEach(() => jest.restoreAllMocks());

  it("AC1: name has Tiếp (next), icon has Hoàn tất and only closes the keyboard", async () => {
    const onSave = await setup();
    expect(screen.getByTestId("category-name-input").props.returnKeyType).toBe("next");
    expect(screen.getByTestId("category-icon-input").props.returnKeyType).toBe("done");
    await fireEvent.changeText(screen.getByTestId("category-name-input"), "Cà phê");
    await fireEvent(screen.getByTestId("category-icon-input"), "submitEditing");
    expect(Keyboard.dismiss).toHaveBeenCalled();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("AC2: empty name saves nothing and shows the reason", async () => {
    const onSave = await setup();
    await fireEvent(screen.getByTestId("category-name-input"), "focus");
    await fireEvent.press(screen.getByTestId("category-save"));
    expect((await screen.findByTestId("category-name-error")).props.children).toBe(vi.categories.nameRequired);
    expect(onSave).not.toHaveBeenCalled();
  });

  it("AC3: pressing the button twice quickly saves once", async () => {
    const onSave = await setup();
    await fireEvent.changeText(screen.getByTestId("category-name-input"), "Cà phê");
    fireEvent.press(screen.getByTestId("category-save"));
    fireEvent.press(screen.getByTestId("category-save"));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
  });
});
