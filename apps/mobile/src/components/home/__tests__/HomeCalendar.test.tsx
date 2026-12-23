import { StyleSheet } from "react-native";
import { render, screen } from "@testing-library/react-native";

import { darkColors, lightColors, tokensFor } from "@/theme/tokens";

import { CalendarGrid, swipeDirection } from "../CalendarGrid";
import { HomeCalendar } from "../HomeCalendar";

jest.mock("react-native-svg", () => {
  const React = require("react");
  const { View } = require("react-native");
  const box = ({ children }: { children?: React.ReactNode }) => <View>{children}</View>;
  return { __esModule: true, default: box, Defs: box, LinearGradient: box, Rect: box, Stop: box, Path: box };
});

let mockScheme: "light" | "dark" = "light";
jest.mock("@/theme/ThemeProvider", () => ({ useTheme: () => require("@/theme/tokens").tokensFor(mockScheme) }));

const noop = () => undefined;
const flat = (id: string) => StyleSheet.flatten(screen.getByTestId(id).props.style);

beforeEach(() => {
  mockScheme = "light";
});

describe("HomeCalendar", () => {
  it("shows a skeleton instead of the grid until the first month has loaded", async () => {
    await render(
      <HomeCalendar
        year={2026}
        month={12}
        data={null}
        stale={false}
        groupCount={0}
        today={null}
        mutedAfter={null}
        onPrevious={noop}
        onNext={noop}
        onOpenPicker={noop}
        onDayPress={noop}
      />,
    );
    expect(screen.getByTestId("home-calendar-skeleton")).toBeTruthy();
    expect(screen.queryByTestId("home-calendar-grid")).toBeNull();
    expect(screen.getByTestId("home-next-month")).toBeTruthy();
  });
});

describe("CalendarGrid", () => {
  const grid = () => (
    <CalendarGrid
      year={2026}
      month={12}
      dayTotals={{ 5: 120_000 }}
      today={12}
      mutedAfter={12}
      onDayPress={noop}
      onSwipe={noop}
    />
  );

  it("uses the theme tokens in light and dark", async () => {
    await render(grid());
    expect(flat("home-day-5").backgroundColor).toBe(lightColors.primarySoft);
    expect(flat("home-day-12").borderColor).toBe(lightColors.primary);
    mockScheme = "dark";
    await screen.unmount();
    await render(grid());
    expect(flat("home-day-5").backgroundColor).toBe(darkColors.primarySoft);
    expect(flat("home-day-12").borderColor).toBe(darkColors.primary);
    expect(tokensFor("dark").colors).toBe(darkColors);
  });

  it("swipeDirection needs a long, mostly horizontal drag", () => {
    expect(swipeDirection(-80, 5)).toBe(1);
    expect(swipeDirection(80, -5)).toBe(-1);
    expect(swipeDirection(-49, 0)).toBe(0);
    expect(swipeDirection(-80, 70)).toBe(0);
  });
});
