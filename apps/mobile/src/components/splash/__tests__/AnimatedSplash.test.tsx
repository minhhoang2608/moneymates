import { act, render } from "@testing-library/react-native";
import { Appearance, StyleSheet, Text, View } from "react-native";

import { AnimatedSplash, SPLASH_Z } from "../AnimatedSplash";
import { SPLASH_BACKGROUND } from "../splashColors";
import { COIN_OFFSET, FADE_OUT_MS, NATIVE_SPLASH_FADE_MS, TOTAL_MS } from "../splashTiming";
import appJson from "../../../../app.json";

let mockReduce = false;
jest.mock("@/lib/motion", () => ({ useReduceMotion: () => mockReduce }));

beforeEach(() => {
  jest.useFakeTimers();
  mockReduce = false;
});
afterEach(() => jest.useRealTimers());

function serialize(node: unknown): string {
  return JSON.stringify(node, (_k, v) => (typeof v === "function" ? undefined : v));
}

describe("AnimatedSplash", () => {
  it("AC2: runs within 800 ms", async () => {
    expect(TOTAL_MS).toBeLessThanOrEqual(800);
    const onDone = jest.fn();
    await render(<AnimatedSplash onDone={onDone} />);
    await act(async () => jest.advanceTimersByTime(TOTAL_MS + FADE_OUT_MS - 1));
    expect(onDone).not.toHaveBeenCalled();
    await act(async () => jest.advanceTimersByTime(1));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("AC2: is an overlay that never gates Home or its data fetch", async () => {
    const fetchHome = jest.fn();
    function Home() {
      fetchHome();
      return <Text>home</Text>;
    }
    const screen = await render(
      <View>
        <Home />
        <AnimatedSplash onDone={() => {}} />
      </View>,
    );
    expect(screen.getByText("home")).toBeTruthy();
    expect(fetchHome).toHaveBeenCalled();
    expect(screen.getByTestId("animated-splash").props.pointerEvents).toBe("auto");
  });

  it("AC1/AC4: sits above the bottom bar and Mate button and takes every touch", async () => {
    const screen = await render(<AnimatedSplash onDone={() => {}} />);
    const style = StyleSheet.flatten(screen.getByTestId("animated-splash").props.style);
    expect(style.zIndex).toBe(SPLASH_Z);
    expect(style.elevation).toBe(SPLASH_Z);
    expect(SPLASH_Z).toBeGreaterThan(8);
    expect(style.position).toBe("absolute");
  });

  it("#1045: the root shares the native splash background, never the flat brand green", async () => {
    const screen = await render(<AnimatedSplash onDone={() => {}} />);
    const style = StyleSheet.flatten(screen.getByTestId("animated-splash").props.style);
    const cfg = appJson.expo.plugins.find((p) => Array.isArray(p) && p[0] === "expo-splash-screen") as unknown as [
      string,
      { backgroundColor: string },
    ];
    expect(style.backgroundColor).toBe(SPLASH_BACKGROUND);
    expect(style.backgroundColor).toBe(cfg[1].backgroundColor);
  });

  it("#1045: reduce motion keeps the shared background", async () => {
    mockReduce = true;
    const screen = await render(<AnimatedSplash onDone={() => {}} />);
    const style = StyleSheet.flatten(screen.getByTestId("animated-splash").props.style);
    expect(style.backgroundColor).toBe(SPLASH_BACKGROUND);
  });

  it("#1045: the animation and the native fade stay within budget", () => {
    expect(TOTAL_MS).toBeLessThanOrEqual(800);
    expect(NATIVE_SPLASH_FADE_MS).toBeLessThanOrEqual(250);
  });

  it("AC2: reduce motion shows the final frame and finishes at once", async () => {
    mockReduce = true;
    const onDone = jest.fn();
    await render(<AnimatedSplash onDone={onDone} />);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("calls onReady on layout", async () => {
    const onReady = jest.fn();
    const screen = await render(<AnimatedSplash onDone={() => {}} onReady={onReady} />);
    screen.getByTestId("animated-splash").props.onLayout();
    expect(onReady).toHaveBeenCalled();
  });

  it("AC3: renders the gradient logo with the design colours (same in light and dark)", async () => {
    const json = async (scheme: "light" | "dark") => {
      jest.spyOn(Appearance, "getColorScheme").mockReturnValue(scheme);
      const screen = await render(<AnimatedSplash onDone={() => {}} />);
      const out = serialize(screen.toJSON());
      await screen.unmount();
      return out;
    };
    const light = await json("light");
    const dark = await json("dark");
    expect(light).toBe(dark);
    // react-native-svg turns colours into ARGB integers (signed in gradient stops, unsigned in fills).
    const argb = (hex: string) => (0xff000000 | parseInt(hex.slice(1), 16)) >>> 0;
    for (const hex of ["#00836B", "#3E63E6", "#FFFFFF", "#8CF0D2", "#10264F", "#08705F"]) {
      const unsigned = argb(hex);
      expect(light.includes(String(unsigned)) || light.includes(String(unsigned | 0))).toBe(true);
    }
    expect(light).toContain("MoneyMates");
    // Coins start apart, at -/+COIN_OFFSET, and meet at 0.
    expect(light).toContain(`"translateX":-${COIN_OFFSET}`);
    expect(light).toContain(`"translateX":${COIN_OFFSET}`);
  });
});
