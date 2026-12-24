import { Keyboard } from "react-native";
import { fireEvent, render, screen } from "@testing-library/react-native";

jest.mock("@/theme/ThemeProvider", () => ({ useTheme: () => require("@/theme/tokens").tokensFor("light") }));

import { SearchField } from "../SearchField";

describe("SearchField", () => {
  afterEach(() => jest.restoreAllMocks());

  it("AC5: shows Tìm, closes the keyboard on submit and keeps the value", async () => {
    const dismiss = jest.spyOn(Keyboard, "dismiss").mockImplementation(() => undefined);
    const onSubmitEditing = jest.fn();
    const onChangeText = jest.fn();
    await render(
      <SearchField
        testID="x"
        iconTestID="x-icon"
        value="abc"
        onChangeText={onChangeText}
        onSubmitEditing={onSubmitEditing}
      />,
    );
    const input = screen.getByTestId("x");
    expect(input.props.returnKeyType).toBe("search");
    expect(input.props.submitBehavior).toBe("blurAndSubmit");
    expect(screen.getByTestId("x-field")).toBeTruthy();
    expect(screen.getByTestId("x-icon")).toBeTruthy();
    await fireEvent(input, "submitEditing", { nativeEvent: { text: "abc" } });
    expect(onSubmitEditing).toHaveBeenCalledTimes(1);
    expect(dismiss).toHaveBeenCalledTimes(1);
    expect(onChangeText).not.toHaveBeenCalled();
    expect(input.props.value).toBe("abc");
  });
});
