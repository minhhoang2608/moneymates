import { AppState, Keyboard, ScrollView, StyleSheet } from "react-native";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import { mockKeyboard } from "@/testing/keyboard";
import { setSpeechRecognizer, type SpeechHandlers } from "@/voice/speech";
import { setSubmitHandler, useMate } from "@/stores/mate";

import { vi } from "@/i18n/vi";
import { MatePopup } from "../MatePopup";

jest.mock("@/theme/ThemeProvider", () => ({ useTheme: () => require("@/theme/tokens").tokensFor("light") }));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
const mockGetProfile = jest.fn(async () => ({ display_name: "Hoàng" }));
jest.mock("@/db/RepositoriesProvider", () => ({
  useRepositories: () => ({ profile: { getProfile: mockGetProfile } }),
}));
let mockOnline = true;
jest.mock("@/lib/network/useIsOnline", () => ({ useIsOnline: () => mockOnline }));
jest.mock("@/lib/motion", () => ({ ...jest.requireActual("@/lib/motion"), useReduceMotion: () => mockReduce }));
let mockReduce = false;
const mockActive = jest.fn();
jest.mock("../MateRobot", () => ({
  MateRobot: (p: { active: boolean }) => {
    mockActive(p.active);
    return null;
  },
}));

afterEach(() => jest.restoreAllMocks());

beforeEach(() => {
  useMate.getState().reset();
  setSubmitHandler(null);
  mockOnline = true;
  mockReduce = false;
  mockActive.mockClear();
  mockGetProfile.mockClear();
});

describe("MatePopup", () => {
  it("mate-close and Android Back dismiss the keyboard before closing (#930)", async () => {
    const dismiss = jest.spyOn(Keyboard, "dismiss").mockImplementation(() => {
      expect(useMate.getState().open).toBe(true);
    });
    useMate.setState({ open: true });
    await render(<MatePopup />);
    await fireEvent.press(screen.getByTestId("mate-close"));
    expect(dismiss).toHaveBeenCalledTimes(1);
    expect(useMate.getState().open).toBe(false);
    await act(async () => useMate.getState().openPopup());
    let modal = screen.getByTestId("mate-popup").parent;
    while (modal && !("onRequestClose" in modal.props)) modal = modal.parent;
    await act(async () => modal!.props.onRequestClose());
    expect(dismiss).toHaveBeenCalledTimes(2);
    expect(useMate.getState().open).toBe(false);
  });

  it("renders nothing until first opened; the shell touches only the profile row, never expenses", async () => {
    await render(<MatePopup />);
    expect(screen.queryByTestId("mate-popup")).toBeNull();
    // The mocked repositories expose only `profile`: any expense query would throw. Jest timing is a loose
    // sanity bound only; the real 100 ms open is a real-device check.
    const t0 = Date.now();
    await act(async () => useMate.getState().openPopup());
    expect(Date.now() - t0).toBeLessThan(1000);
    expect(screen.getByTestId("mate-popup")).toBeTruthy();
    expect(await screen.findByText("Chào Hoàng, mình là Mate")).toBeTruthy();
  });

  it("keeps the input row and the newest message above the Android keyboard (#705)", async () => {
    const keyboard = mockKeyboard("android");
    const toEnd = jest
      .spyOn(ScrollView.prototype as unknown as { scrollToEnd: () => void }, "scrollToEnd")
      .mockImplementation(() => {});
    useMate.setState({ open: true });
    await render(<MatePopup />);
    await act(async () => useMate.getState().submit("An trả lẩu 800k"));
    const style = (id: string, prop = "style") => StyleSheet.flatten(screen.getByTestId(id).props[prop]);
    const popup = style("mate-popup");
    const closed = { row: style("mate-input-row"), list: style("mate-list", "contentContainerStyle") };
    await keyboard.show(300);
    // The input row is drawn above the keyboard and the end of the chat is as far up; nothing gets shorter.
    expect(style("mate-input-row").transform).toEqual([{ translateY: -300 }]);
    expect(style("mate-list", "contentContainerStyle").paddingBottom).toBe(14 + 300);
    expect(style("mate-popup")).toEqual(popup);
    toEnd.mockClear();
    await fireEvent(screen.getByTestId("mate-list"), "contentSizeChange", 288, 600);
    await waitFor(() => expect(toEnd).toHaveBeenCalled());
    // Enter sends and closes the keyboard: the whole chat is back for the answer.
    await keyboard.hide();
    expect(style("mate-input-row")).toEqual(closed.row);
    expect(style("mate-list", "contentContainerStyle")).toEqual(closed.list);
    expect(style("mate-popup")).toEqual(popup);
  });

  it("shows the offline banner only without network", async () => {
    mockOnline = false;
    useMate.setState({ open: true });
    await render(<MatePopup />);
    expect(screen.getByText("Đang không có mạng")).toBeTruthy();
    await screen.unmount();
    mockOnline = true;
    await render(<MatePopup />);
    expect(screen.queryByText("Đang không có mạng")).toBeNull();
  });

  it("fills the input from a suggestion chip and runs it only on Gửi", async () => {
    const handler = jest.fn(async (s: string) => [{ text: `echo ${s}` }]);
    setSubmitHandler(handler);
    useMate.setState({ open: true });
    await render(<MatePopup />);
    await fireEvent.press(screen.getByText("An trả lẩu 800k"));
    expect(screen.getByTestId("mate-input").props.value).toBe("An trả lẩu 800k");
    expect(handler).not.toHaveBeenCalled();
    await act(async () => await fireEvent.press(screen.getByTestId("mate-send")));
    expect(handler).toHaveBeenCalledWith("An trả lẩu 800k");
    expect(await screen.findByText("echo An trả lẩu 800k")).toBeTruthy();
  });

  it("voice fills the input as editable text and nothing runs until Gửi", async () => {
    let h!: SpeechHandlers;
    setSpeechRecognizer({
      requestPermission: async () => true,
      start: (_l, handlers) => {
        h = handlers;
      },
      stop: () => h.onEnd(),
    });
    const handler = jest.fn(async () => []);
    setSubmitHandler(handler);
    useMate.setState({ open: true });
    await render(<MatePopup />);
    await act(async () => await fireEvent.press(screen.getByTestId("mate-mic")));
    await act(async () => h.onText("An trả"));
    await act(async () => h.onText("An trả lẩu 800k"));
    expect(screen.getByTestId("mate-input").props.value).toBe("An trả lẩu 800k");
    await act(async () => h.onEnd());
    await fireEvent.changeText(screen.getByTestId("mate-input"), "An trả lẩu 900k");
    expect(handler).not.toHaveBeenCalled();
    await act(async () => await fireEvent.press(screen.getByTestId("mate-send")));
    expect(handler).toHaveBeenCalledWith("An trả lẩu 900k");
    setSpeechRecognizer(null);
  });

  it("shows the listening sheet with live text, then stop closes it and the text waits in the input (#838)", async () => {
    let h!: SpeechHandlers;
    const stop = jest.fn(() => h.onEnd());
    setSpeechRecognizer({
      requestPermission: async () => true,
      start: (_l, handlers) => {
        h = handlers;
      },
      stop,
    });
    const handler = jest.fn(async () => []);
    setSubmitHandler(handler);
    useMate.setState({ open: true });
    await render(<MatePopup />);
    expect(screen.queryByTestId("mate-listening-sheet")).toBeNull();
    await act(async () => await fireEvent.press(screen.getByTestId("mate-mic")));
    expect(screen.getByTestId("mate-listening-sheet")).toBeTruthy();
    expect(screen.getByText(vi.voice.listening)).toBeTruthy();
    expect(screen.getByTestId("voice-bars", { hidden: true })).toBeTruthy();
    await act(async () => h.onText("An trả lẩu 800k"));
    expect(screen.getByTestId("mate-listening-text")).toHaveTextContent("An trả lẩu 800k");
    await act(async () => h.onVolume?.(0.5));
    await act(async () => await fireEvent.press(screen.getByTestId("mate-voice-stop")));
    expect(stop).toHaveBeenCalled();
    expect(screen.queryByTestId("mate-listening-sheet")).toBeNull();
    expect(screen.getByTestId("mate-input").props.value).toBe("An trả lẩu 800k");
    expect(handler).not.toHaveBeenCalled();
    setSpeechRecognizer(null);
  });

  it("a speech error closes the listening sheet and shows the notice (#838)", async () => {
    let h!: SpeechHandlers;
    setSpeechRecognizer({
      requestPermission: async () => true,
      start: (_l, handlers) => {
        h = handlers;
      },
      stop: jest.fn(),
    });
    useMate.setState({ open: true });
    await render(<MatePopup />);
    await act(async () => await fireEvent.press(screen.getByTestId("mate-mic")));
    await act(async () => h.onError("no-speech"));
    expect(screen.queryByTestId("mate-listening-sheet")).toBeNull();
    expect(screen.getByTestId("mate-voice-notice")).toBeTruthy();
    setSpeechRecognizer(null);
  });

  it("unavailable speech: nothing starts, notice with Nhập tay focuses the input", async () => {
    const start = jest.fn();
    setSpeechRecognizer({ isAvailable: () => false, requestPermission: async () => true, start, stop: jest.fn() });
    useMate.setState({ open: true });
    await render(<MatePopup />);
    await act(async () => await fireEvent.press(screen.getByTestId("mate-mic")));
    expect(start).not.toHaveBeenCalled();
    expect(screen.getByTestId("mate-mic").props.accessibilityState.selected).toBe(false);
    expect(screen.getByTestId("mate-voice-notice")).toBeTruthy();
    expect(screen.getByText(vi.voice.unavailable)).toBeTruthy();
    await fireEvent.press(screen.getByTestId("mate-voice-manual"));
    expect(screen.queryByTestId("mate-voice-notice")).toBeNull();
    setSpeechRecognizer(null);
  });

  it("a client error mid-session shows the notice and typing hides it", async () => {
    let h!: SpeechHandlers;
    setSpeechRecognizer({
      requestPermission: async () => true,
      start: (_l, handlers) => {
        h = handlers;
      },
      stop: jest.fn(),
    });
    useMate.setState({ open: true });
    await render(<MatePopup />);
    await act(async () => await fireEvent.press(screen.getByTestId("mate-mic")));
    await act(async () => h.onError("unavailable"));
    expect(screen.getByTestId("mate-voice-notice")).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId("mate-input"), "a");
    expect(screen.queryByTestId("mate-voice-notice")).toBeNull();
    setSpeechRecognizer(null);
  });

  it("shows the typing dots while processing and closes with ×", async () => {
    let release: (v: { text: string }[]) => void = () => {};
    setSubmitHandler(() => new Promise((r) => (release = r)));
    useMate.setState({ open: true });
    await render(<MatePopup />);
    await fireEvent.changeText(screen.getByTestId("mate-input"), "hi");
    await act(async () => await fireEvent.press(screen.getByTestId("mate-send")));
    expect(screen.getByTestId("mate-typing")).toBeTruthy();
    await act(async () => release([]));
    expect(screen.queryByTestId("mate-typing")).toBeNull();
    await fireEvent.press(screen.getByTestId("mate-close"));
    expect(useMate.getState().open).toBe(false);
  });

  describe("robot animation wiring", () => {
    const lastActive = () => mockActive.mock.calls[mockActive.mock.calls.length - 1][0];
    it("animates while open and the app is active", async () => {
      await render(<MatePopup />);
      await act(async () => useMate.getState().openPopup());
      expect(lastActive()).toBe(true);
    });
    it("stops on background, on close and under reduce motion", async () => {
      let handler: (s: string) => void = () => {};
      jest.spyOn(AppState, "addEventListener").mockImplementation(((_: string, h: (s: string) => void) => {
        handler = h;
        return { remove: jest.fn() };
      }) as never);
      await render(<MatePopup />);
      await act(async () => useMate.getState().openPopup());
      await act(async () => handler("background"));
      expect(lastActive()).toBe(false);
      await act(async () => handler("active"));
      expect(lastActive()).toBe(true);
      mockActive.mockClear();
      await act(async () => useMate.getState().closePopup());
      expect(mockActive.mock.calls.some(([a]) => a === true)).toBe(false);
    });
    it("stays still under reduce motion", async () => {
      mockReduce = true;
      await render(<MatePopup />);
      await act(async () => useMate.getState().openPopup());
      expect(lastActive()).toBe(false);
    });
  });

  it("shows Huỷ and Nhập tay under the typing dots when the AI is slow", async () => {
    const run = jest.fn(async () => null);
    useMate.setState({
      open: true,
      status: "processing",
      slow: {
        text: "Mình vẫn đang nghĩ, chờ mình chút nhé…",
        actions: [
          { label: "Huỷ", run },
          { label: "Nhập tay", run: jest.fn(async () => null) },
        ],
      },
    });
    await render(<MatePopup />);
    expect(screen.getByTestId("mate-slow")).toBeTruthy();
    expect(screen.getByText("Mình vẫn đang nghĩ, chờ mình chút nhé…")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("mate-slow-cancel"));
    await waitFor(() => expect(run).toHaveBeenCalledTimes(1));
  });

  it("shows the mic for an empty draft and Gửi once text is typed, in the same input row (#791)", async () => {
    useMate.setState({ open: true });
    await render(<MatePopup />);
    expect(screen.getByTestId("mate-input-row")).toBeTruthy();
    expect(screen.getByTestId("mate-mic")).toBeTruthy();
    expect(screen.queryByTestId("mate-send")).toBeNull();
    await fireEvent.changeText(screen.getByTestId("mate-input"), "An trả lẩu 800k");
    expect(screen.getByTestId("mate-send")).toBeTruthy();
    expect(screen.queryByTestId("mate-mic")).toBeNull();
    expect(screen.getByTestId("mate-input-row")).toBeTruthy();
  });
});
