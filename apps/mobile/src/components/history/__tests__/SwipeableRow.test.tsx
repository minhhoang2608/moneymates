import { fireEvent, render, screen } from "@testing-library/react-native";
import { act } from "@testing-library/react-native";
import { PanResponder, StyleSheet, Text } from "react-native";

import { SwipeableRow, swipeReleaseAction } from "../SwipeableRow";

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

  describe("#1042 swipe state", () => {
    type Handlers = { onPanResponderRelease: (e: unknown, g: { dx: number; dy: number }) => void };
    let handlers: Handlers;
    beforeEach(() => {
      jest.useFakeTimers();
      const real = PanResponder.create.bind(PanResponder);
      jest.spyOn(PanResponder, "create").mockImplementation((cfg) => {
        handlers = cfg as unknown as Handlers;
        return real(cfg);
      });
    });
    afterEach(() => {
      jest.restoreAllMocks();
      jest.useRealTimers();
    });
    const release = async (dx: number) => {
      await act(async () => {
        handlers.onPanResponderRelease({}, { dx, dy: 0 });
        jest.advanceTimersByTime(400);
      });
    };

    it.each(["history", "group-expense"])(
      "closes after Sửa (%s), the next swipe does not ask to delete",
      async (prefix) => {
        const onEdit = jest.fn();
        const onDelete = jest.fn();
        await setup({ onEdit, onDelete, testIDPrefix: prefix });
        await release(-100);
        await fireEvent.press(screen.getByTestId(`${prefix}-edit-a`));
        expect(onEdit).toHaveBeenCalledTimes(1);
        await release(-100);
        expect(onDelete).not.toHaveBeenCalled();
      },
    );

    it("closes after Xoá is tapped (or cancelled)", async () => {
      const onDelete = jest.fn();
      await setup({ onDelete });
      await release(-100);
      await fireEvent.press(screen.getByTestId("history-delete-a"));
      expect(onDelete).toHaveBeenCalledTimes(1);
      await release(-100);
      expect(onDelete).toHaveBeenCalledTimes(1);
    });

    it("accessibility actions also close the row", async () => {
      const onEdit = jest.fn();
      const onDelete = jest.fn();
      await setup({ onEdit, onDelete });
      const el = screen.getByTestId("history-delete-a").parent!.parent!;
      await release(-100);
      await fireEvent(el, "accessibilityAction", { nativeEvent: { actionName: "edit" } });
      await release(-100);
      expect(onDelete).not.toHaveBeenCalled();
    });

    it("a swipe from an open row does not ask to delete, a full swipe from closed does", async () => {
      const onDelete = jest.fn();
      await setup({ onDelete });
      await release(-100);
      await release(-150);
      expect(onDelete).not.toHaveBeenCalled();
      await release(220); // close
      await release(-220);
      expect(onDelete).toHaveBeenCalledTimes(1);
    });

    it("swipeReleaseAction", () => {
      expect(swipeReleaseAction(false, -220)).toEqual({ to: 0, askDelete: true });
      expect(swipeReleaseAction(false, -100)).toEqual({ to: -144, askDelete: false });
      expect(swipeReleaseAction(false, -30)).toEqual({ to: 0, askDelete: false });
      expect(swipeReleaseAction(true, -150)).toEqual({ to: -144, askDelete: false });
      expect(swipeReleaseAction(true, 100)).toEqual({ to: 0, askDelete: false });
      expect(swipeReleaseAction(true, -10)).toEqual({ to: -144, askDelete: false });
    });
  });

  describe("#1051 actions hidden while closed", () => {
    type H = {
      onPanResponderRelease: (e: unknown, g: { dx: number; dy: number }) => void;
      onPanResponderMove: (e: unknown, g: { dx: number; dy: number }) => void;
    };
    let handlers: H;
    beforeEach(() => {
      jest.useFakeTimers();
      const real = PanResponder.create.bind(PanResponder);
      jest.spyOn(PanResponder, "create").mockImplementation((cfg) => {
        handlers = cfg as unknown as H;
        return real(cfg);
      });
    });
    afterEach(() => {
      jest.restoreAllMocks();
      jest.useRealTimers();
    });
    const opacity = (id: string) => {
      const o = StyleSheet.flatten(screen.getByTestId(id).props.style).opacity;
      return typeof o === "number" ? o : (o as { __getValue(): number }).__getValue();
    };
    const release = async (dx: number) => {
      await act(async () => {
        handlers.onPanResponderRelease({}, { dx, dy: 0 });
        jest.advanceTimersByTime(400);
      });
    };

    it.each(["history", "group-expense"])("a closed row hides its actions (%s)", async (prefix) => {
      await setup({ onEdit: jest.fn(), testIDPrefix: prefix });
      expect(opacity(`${prefix}-actions-a`)).toBe(0);
    });

    it("an open row shows both actions and both are pressable", async () => {
      const onEdit = jest.fn();
      const onDelete = jest.fn();
      await setup({ onEdit, onDelete });
      await act(async () => {
        handlers.onPanResponderMove({}, { dx: -100, dy: 0 });
      });
      expect(opacity("history-actions-a")).toBe(1);
      await fireEvent.press(screen.getByTestId("history-edit-a"));
      expect(onEdit).toHaveBeenCalledTimes(1);
      await fireEvent.press(screen.getByTestId("history-delete-a"));
      expect(onDelete).toHaveBeenCalledTimes(1);
    });

    it("both actions appear as soon as the row moves", async () => {
      await setup({ onEdit: jest.fn() });
      await act(async () => {
        handlers.onPanResponderMove({}, { dx: -20, dy: 0 });
      });
      expect(opacity("history-actions-a")).toBe(1);
      expect(screen.getByText("Sửa")).toBeTruthy();
      expect(screen.getByText("Xoá")).toBeTruthy();
    });
  });
});
