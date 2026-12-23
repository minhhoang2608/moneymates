import { act, fireEvent, render, screen } from "@testing-library/react-native";

import { BackHandler } from "react-native";

import { tokensFor } from "@/theme/tokens";

import { BottomBar } from "../BottomBar";

const mockPush = jest.fn();
jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockPush }), usePathname: () => "/" }));
jest.mock("@/theme/ThemeProvider", () => ({ useTheme: () => require("@/theme/tokens").tokensFor("light") }));

const mockEnsurePermission = jest.fn(async (_p: string) => true);
jest.mock("@/lib/permissions", () => ({ ensurePermission: (p: string) => mockEnsurePermission(p) }));

const mockLight = jest.fn();
jest.mock("@/lib/haptics", () => ({ haptics: { light: () => mockLight() } }));

let mockReduce = false;
jest.mock("@/lib/motion", () => ({
  ...jest.requireActual("@/lib/motion"),
  useReduceMotion: () => mockReduce,
}));

const mockWithSpring = jest.fn((to: number) => to);
const mockWithDelay = jest.fn((_ms: number, anim: unknown) => anim);
jest.mock("react-native-reanimated", () => {
  const base = require("../../../jest.reanimated-mock");
  return {
    ...base,
    withSpring: (to: number) => mockWithSpring(to),
    withDelay: (ms: number, a: unknown) => mockWithDelay(ms, a),
  };
});

beforeEach(() => {
  mockPush.mockClear();
  mockLight.mockClear();
  mockWithSpring.mockClear();
  mockWithDelay.mockClear();
  mockEnsurePermission.mockClear();
  mockReduce = false;
});

const renderBar = async (onTabPress = jest.fn()) => {
  await render(<BottomBar activeRoute="index" onTabPress={onTabPress} />);
  return onTabPress;
};

describe("BottomBar", () => {
  it("shows Home, Lịch sử, +, Nhóm, Hồ sơ in order", async () => {
    await renderBar();
    const bar = screen.getByTestId("bottom-bar");
    const ids = (bar.children as { props: { testID?: string } }[]).map((c) => c.props.testID);
    expect(ids).toEqual([
      "bottom-tab-home",
      "bottom-tab-history",
      "bottom-bar-plus",
      "bottom-tab-groups",
      "bottom-tab-profile",
    ]);
    expect(screen.getByText("Home")).toBeTruthy();
    expect(screen.getByLabelText("Thêm chi tiêu")).toBeTruthy();
  });

  it("reports tab presses", async () => {
    const onTabPress = await renderBar();
    await fireEvent.press(screen.getByTestId("bottom-tab-groups"));
    expect(onTabPress).toHaveBeenCalledWith("groups");
  });

  it("opens the menu: label Đóng, four buttons, + rotates 135°", async () => {
    await renderBar();
    await fireEvent.press(screen.getByTestId("bottom-bar-plus"));
    const plus = screen.getByTestId("bottom-bar-plus");
    expect(plus.props.accessibilityLabel).toBe("Đóng");
    expect(plus.props.accessibilityState.expanded).toBe(true);
    for (const l of ["Nhập tay", "Voice", "Chụp bill", "Quét QR"]) expect(screen.getByText(l)).toBeTruthy();
    expect(mockWithSpring).toHaveBeenCalledWith(135);
    expect(screen.getByTestId("plus-menu-dim")).toBeTruthy();
    expect(mockLight).toHaveBeenCalled();
    const delays = mockWithDelay.mock.calls.map((c) => c[0]);
    expect(delays).toEqual(expect.arrayContaining([0, 70, 140, 210]));
  });

  it("closes from the × and from the dim layer", async () => {
    await renderBar();
    await fireEvent.press(screen.getByTestId("bottom-bar-plus"));
    await fireEvent.press(screen.getByTestId("bottom-bar-plus"));
    expect(screen.getByTestId("bottom-bar-plus").props.accessibilityLabel).toBe("Thêm chi tiêu");
    await fireEvent.press(screen.getByTestId("bottom-bar-plus"));
    await fireEvent.press(screen.getByTestId("plus-menu-dim"));
    expect(screen.getByTestId("bottom-bar-plus").props.accessibilityState.expanded).toBe(false);
  });

  it.each([
    ["plus-menu-manual", "/transaction/new", {}],
    ["plus-menu-voice", "/transaction/new", { mode: "voice" }],
    ["plus-menu-bill", "/transaction/new", { mode: "bill" }],
    ["plus-menu-scan", "/scan", {}],
  ])("%s opens %s immediately and closes the menu", async (id, pathname, params) => {
    await renderBar();
    await fireEvent.press(screen.getByTestId("bottom-bar-plus"));
    await act(async () => {
      await fireEvent.press(screen.getByTestId(id));
    });
    expect(mockPush).toHaveBeenCalledWith({ pathname, params });
    expect(mockEnsurePermission).toHaveBeenCalledTimes(id === "plus-menu-scan" ? 1 : 0);
    expect(screen.getByTestId("bottom-bar-plus").props.accessibilityState.expanded).toBe(false);
  });

  it("with reduce motion shows everything at once, no springs or delays, still haptic", async () => {
    mockReduce = true;
    await renderBar();
    await fireEvent.press(screen.getByTestId("bottom-bar-plus"));
    expect(mockWithSpring).not.toHaveBeenCalled();
    expect(mockWithDelay).not.toHaveBeenCalled();
    expect(screen.getByTestId("plus-menu-scan")).toBeTruthy();
    expect(mockLight).toHaveBeenCalled();
    expect(tokensFor("light").scheme).toBe("light");
  });

  describe("Android Back", () => {
    let handlers: (() => boolean)[];
    let removes: jest.Mock[];
    beforeEach(() => {
      handlers = [];
      removes = [];
      jest.spyOn(BackHandler, "addEventListener").mockImplementation((_e, h) => {
        const remove = jest.fn(() => {
          handlers = handlers.filter((x) => x !== h);
        });
        handlers.push(h as () => boolean);
        removes.push(remove);
        return { remove };
      });
    });
    afterEach(() => jest.restoreAllMocks());

    it("closes the open menu with the normal animation and does not navigate", async () => {
      await renderBar();
      await fireEvent.press(screen.getByTestId("bottom-bar-plus"));
      expect(handlers).toHaveLength(1);
      mockWithSpring.mockClear();
      let consumed = false;
      await act(async () => {
        consumed = handlers[0]();
      });
      expect(consumed).toBe(true);
      const plus = screen.getByTestId("bottom-bar-plus");
      expect(plus.props.accessibilityState.expanded).toBe(false);
      expect(plus.props.accessibilityLabel).toBe("Thêm chi tiêu");
      expect(mockWithSpring).toHaveBeenCalledWith(0);
      expect(mockPush).not.toHaveBeenCalled();
    });

    it("closes with reduce motion too, without springs", async () => {
      mockReduce = true;
      await renderBar();
      await fireEvent.press(screen.getByTestId("bottom-bar-plus"));
      await act(async () => {
        handlers[0]();
      });
      expect(screen.getByTestId("bottom-bar-plus").props.accessibilityState.expanded).toBe(false);
      expect(mockWithSpring).not.toHaveBeenCalled();
    });

    it("registers no listener while closed and removes it after closing", async () => {
      await renderBar();
      expect(handlers).toHaveLength(0);
      await fireEvent.press(screen.getByTestId("bottom-bar-plus"));
      expect(handlers).toHaveLength(1);
      await fireEvent.press(screen.getByTestId("bottom-bar-plus"));
      expect(removes[0]).toHaveBeenCalled();
      expect(handlers).toHaveLength(0);
    });

    it("removes the listener when unmounted while open", async () => {
      const view = await render(<BottomBar activeRoute="index" onTabPress={jest.fn()} />);
      await fireEvent.press(screen.getByTestId("bottom-bar-plus"));
      await view.unmount();
      expect(removes[0]).toHaveBeenCalled();
      expect(handlers).toHaveLength(0);
    });
  });
});
