import { fireEvent, render, screen } from "@testing-library/react-native";
import { StyleSheet, Text } from "react-native";

import { SwipeableRow } from "../SwipeableRow";

jest.mock("@/theme/ThemeProvider", () => ({
  useTheme: () => require("@/theme/tokens").tokensFor("light"),
}));

function setup(props: { onEdit?: () => void; onDelete?: () => void; testIDPrefix?: string } = {}) {
  const onDelete = props.onDelete ?? jest.fn();
  return render(
    <SwipeableRow id="a" onDelete={onDelete} onEdit={props.onEdit} testIDPrefix={props.testIDPrefix}>
      <Text>row</Text>
    </SwipeableRow>,
  );
}

describe("SwipeableRow", () => {
  it.each([
    ["light", "#DDEBFF", "#1874C7"],
    ["dark", "#1B3156", "#8FC4FF"],
  ] as const)("#711: the Sửa action is blue in the %s theme", async (scheme, bg, fg) => {
    const { tokensFor } = jest.requireActual("@/theme/tokens");
    const tokens = tokensFor(scheme);
    expect(tokens.colors.editActionBg).toBe(bg);
    expect(tokens.colors.editActionText).toBe(fg);
  });

  it("#711: the Sửa action uses the edit colours", async () => {
    await setup({ onEdit: jest.fn() });
    expect(StyleSheet.flatten(screen.getByTestId("history-edit-a").props.style).backgroundColor).toBe("#DDEBFF");
    expect(StyleSheet.flatten(screen.getByText("Sửa").props.style).color).toBe("#1874C7");
  });

  it("renders Sửa and Xoá and calls the matching callback", async () => {
    const onEdit = jest.fn();
    const onDelete = jest.fn();
    await setup({ onEdit, onDelete });
    expect(screen.getByText("Sửa")).toBeTruthy();
    expect(screen.getByText("Xoá")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("history-edit-a"));
    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(onDelete).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId("history-delete-a"));
    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it("uses the testID prefix", async () => {
    await setup({ onEdit: jest.fn(), testIDPrefix: "group-expense" });
    expect(screen.getByTestId("group-expense-edit-a")).toBeTruthy();
    expect(screen.getByTestId("group-expense-delete-a")).toBeTruthy();
  });

  it("exposes edit and delete accessibility actions", async () => {
    const onEdit = jest.fn();
    const onDelete = jest.fn();
    await setup({ onEdit, onDelete });
    const el = screen.getByTestId("history-delete-a").parent!.parent!;
    await fireEvent(el, "accessibilityAction", { nativeEvent: { actionName: "delete" } });
    await fireEvent(el, "accessibilityAction", { nativeEvent: { actionName: "edit" } });
    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(onEdit).toHaveBeenCalledTimes(1);
  });
});
