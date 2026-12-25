import { render, screen } from "@testing-library/react-native";

import { CalendarGrid } from "../CalendarGrid";

jest.mock("@/theme/ThemeProvider", () => ({ useTheme: () => require("@/theme/tokens").tokensFor("light") }));

const noop = () => undefined;
const props = { today: null, mutedAfter: null, onDayPress: noop, onSwipe: noop };

describe("CalendarGrid while the new month loads (#1056)", () => {
  it("draws the cells without the previous month's amounts while stale, and with them once loaded", async () => {
    const { rerender } = await render(<CalendarGrid year={2026} month={12} dayTotals={{ 5: 120_000 }} {...props} />);
    expect(screen.getByText("120k")).toBeTruthy();

    await rerender(<CalendarGrid year={2027} month={1} dayTotals={{ 5: 120_000 }} stale {...props} />);
    expect(screen.queryByText("120k")).toBeNull();
    expect(screen.getByTestId("home-day-5")).toBeTruthy();

    await rerender(<CalendarGrid year={2027} month={1} dayTotals={{ 7: 50_000 }} {...props} />);
    expect(screen.getByText("50k")).toBeTruthy();
    expect(screen.queryByText("120k")).toBeNull();
  });
});
