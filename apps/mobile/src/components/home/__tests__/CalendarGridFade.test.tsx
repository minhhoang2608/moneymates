import { useEffect } from "react";
import { render, screen } from "@testing-library/react-native";

import { CalendarGrid } from "../CalendarGrid";

/** What happened, in order: shared value writes (layout phase of the commit) and the passive effect probe. */
const mockEvents: string[] = [];
let mockReduce = false;

jest.mock("@/theme/ThemeProvider", () => ({ useTheme: () => require("@/theme/tokens").tokensFor("light") }));
jest.mock("@/lib/motion", () => ({
  ...jest.requireActual("@/lib/motion"),
  useReduceMotion: () => mockReduce,
}));
jest.mock("react-native-reanimated", () => {
  const base = jest.requireActual("../../../../jest.reanimated-mock");
  const shared = {
    value: 1,
    get: () => shared.value,
    set: (v: unknown) => mockEvents.push(`set:${JSON.stringify(v)}`),
  };
  return {
    ...base,
    useSharedValue: () => shared,
    useAnimatedStyle: () => ({}),
    withTiming: (to: number) => ({ timingTo: to }),
  };
});

const noop = () => undefined;
const props = { today: null, mutedAfter: null, onDayPress: noop, onSwipe: noop };

function Probe() {
  useEffect(() => {
    mockEvents.push("passive-effect");
  });
  return null;
}

// The probe comes first, so its passive effect runs before any passive effect of the grid.
const grid = (year: number, month: number, total: number) => (
  <>
    <Probe />
    <CalendarGrid year={year} month={month} dayTotals={{ 5: total }} {...props} />
  </>
);

beforeEach(() => {
  mockEvents.length = 0;
  mockReduce = false;
});

describe("CalendarGrid month fade (#1056)", () => {
  it("drops the opacity to its start value in the layout phase, before the passive effects", async () => {
    const { rerender } = await render(grid(2026, 12, 120_000));
    expect(mockEvents).not.toContain("set:0.5");
    mockEvents.length = 0;

    await rerender(grid(2027, 1, 50_000));
    // Start value, then the timing, both before any passive effect of the same commit: no full → half flash.
    expect(mockEvents.slice(0, 3)).toEqual(["set:0.5", 'set:{"timingTo":1}', "passive-effect"]);
    expect(screen.getByText("50k")).toBeTruthy();
  });

  it("does not touch the opacity on a rerender of the same month", async () => {
    const { rerender } = await render(grid(2026, 12, 120_000));
    mockEvents.length = 0;
    await rerender(grid(2026, 12, 90_000));
    expect(mockEvents.filter((e) => e.startsWith("set:"))).toEqual([]);
  });

  it("with reduced motion never sets the opacity and draws the new totals once", async () => {
    mockReduce = true;
    const { rerender } = await render(grid(2026, 12, 120_000));
    mockEvents.length = 0;
    await rerender(grid(2027, 1, 50_000));
    expect(mockEvents.filter((e) => e.startsWith("set:"))).toEqual([]);
    expect(screen.getByText("50k")).toBeTruthy();
    expect(screen.queryByText("120k")).toBeNull();
  });
});
