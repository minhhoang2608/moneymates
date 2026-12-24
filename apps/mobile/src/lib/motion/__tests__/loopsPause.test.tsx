import fs from "node:fs";
import path from "node:path";

import { act, render } from "@testing-library/react-native";
import { cloneElement, type ReactElement } from "react";
import { AppState } from "react-native";

import { TypingDots } from "@/components/mate/TypingDots";
import { ScanFrame } from "@/components/scanner/ScanFrame";
import { Skeleton } from "@/components/Skeleton";
import { VoiceBars } from "@/components/voice/VoiceBars";

type SharedValue = { value: unknown; get: () => unknown; set: (v: unknown) => void };
const LOOP = "loop";
const mockValues = new Set<SharedValue>();

jest.mock("react-native-reanimated", () => {
  const React = require("react");
  return {
    ...require("../../../../jest.reanimated-mock"),
    useSharedValue: (init: unknown) => {
      const [v] = React.useState(() => {
        const box: SharedValue = { value: init, get: () => box.value, set: (x) => void (box.value = x) };
        mockValues.add(box);
        return box;
      });
      return v;
    },
    useAnimatedStyle: () => ({}),
    withRepeat: () => "loop",
    withDelay: (_ms: number, anim: unknown) => anim,
    cancelAnimation: (v: SharedValue) => {
      if (v.value === "loop") v.value = 0;
    },
  };
});
let mockFocused = true;
jest.mock("expo-router", () => ({ useIsFocused: () => mockFocused }));
jest.mock("@/theme/ThemeProvider", () => ({ useTheme: () => require("@/theme/tokens").tokensFor("light") }));

const running = () => [...mockValues].filter((v) => v.value === LOOP).length;

let handlers: ((s: string) => void)[] = [];
const goTo = (state: "active" | "background" | "inactive") => act(async () => handlers.forEach((h) => h(state)));

beforeEach(() => {
  mockValues.clear();
  mockFocused = true;
  handlers = [];
  jest.spyOn(AppState, "addEventListener").mockImplementation(((_: string, h: (s: string) => void) => {
    handlers.push(h);
    return { remove: () => (handlers = handlers.filter((x) => x !== h)) };
  }) as never);
});
afterEach(() => jest.restoreAllMocks());

const LOOPING: [string, ReactElement, number][] = [
  ["TypingDots", <TypingDots key="t" reduceMotion={false} />, 3],
  ["Skeleton", <Skeleton key="s" />, 1],
  ["ScanFrame", <ScanFrame key="f" />, 1],
  ["VoiceBars", <VoiceBars key="v" active reduceMotion={false} level={null} />, 10],
];

describe("looping animations (#582 AC3, AC4)", () => {
  it.each(LOOPING)(
    "%s stops in the background, resumes in the foreground and ends on unmount",
    async (_, el, loops) => {
      const { unmount } = await render(el);
      expect(running()).toBe(loops);
      await goTo("background");
      expect(running()).toBe(0);
      await goTo("active");
      expect(running()).toBe(loops);
      await goTo("inactive");
      expect(running()).toBe(0);
      await goTo("active");
      await unmount();
      expect(running()).toBe(0);
      expect(handlers).toEqual([]);
    },
  );

  it.each(LOOPING)("%s stops while its screen is not focused and resumes on focus", async (_, el, loops) => {
    const view = await render(el);
    expect(running()).toBe(loops);
    mockFocused = false;
    await view.rerender(cloneElement(el));
    expect(running()).toBe(0);
    mockFocused = true;
    await view.rerender(cloneElement(el));
    expect(running()).toBe(loops);
  });

  it("every file with a loop is covered here and uses useLoopsAllowed", () => {
    const root = path.join(__dirname, "../../../..");
    const sources = ["src", "app"]
      .flatMap((dir) =>
        fs.readdirSync(path.join(root, dir), { recursive: true, encoding: "utf8" }).map((f) => path.join(dir, f)),
      )
      .filter((f) => /\.tsx?$/.test(f) && !f.includes("__tests__"));
    const read = (f: string) => fs.readFileSync(path.join(root, f), "utf8");
    const looping = sources.filter((f) => /\bwithRepeat\(|\bAnimated\.loop\(/.test(read(f)));
    expect(looping.map((f) => path.basename(f, ".tsx")).sort()).toEqual(LOOPING.map(([name]) => name).sort());
    for (const f of looping) expect(read(f)).toMatch(/useLoopsAllowed\(\)/);
    const robot = read("src/components/mate/MateRobot.tsx");
    expect(robot).not.toMatch(/withRepeat\(/);
    expect(robot).toMatch(/useLoopsAllowed\(\)/);
  });
});
