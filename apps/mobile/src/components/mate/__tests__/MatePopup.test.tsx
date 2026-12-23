import { act, fireEvent, render, screen } from "@testing-library/react-native";

import { setSpeechRecognizer, type SpeechHandlers } from "@/voice/speech";
import { setSubmitHandler, useMate } from "@/stores/mate";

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
jest.mock("@/lib/motion", () => ({ ...jest.requireActual("@/lib/motion"), useReduceMotion: () => false }));

beforeEach(() => {
  useMate.getState().reset();
  setSubmitHandler(null);
  mockOnline = true;
  mockGetProfile.mockClear();
});

describe("MatePopup", () => {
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
});
