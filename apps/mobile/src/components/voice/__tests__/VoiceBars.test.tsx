import { render, screen } from "@testing-library/react-native";

import { BAR_HEIGHTS, VoiceBars } from "../VoiceBars";

jest.mock("@/theme/ThemeProvider", () => ({ useTheme: () => require("@/theme/tokens").tokensFor("light") }));

describe("VoiceBars (#838)", () => {
  it("renders ten bars at the design heights while listening", async () => {
    await render(<VoiceBars active level={null} reduceMotion={false} />);
    const bars = screen.getAllByTestId(/^voice-bar-\d+$/, { hidden: true });
    expect(bars).toHaveLength(BAR_HEIGHTS.length);
    expect(screen.getByTestId("voice-bar-4", { hidden: true }).props.style).toEqual(
      expect.arrayContaining([expect.objectContaining({ height: 48 })]),
    );
  });

  it("is flat when idle", async () => {
    await render(<VoiceBars active={false} level={null} reduceMotion={false} />);
    expect(screen.getByTestId("voice-bar-4", { hidden: true }).props.style).toEqual(
      expect.arrayContaining([expect.objectContaining({ height: 6 })]),
    );
  });

  it("renders with a level and with reduce motion", async () => {
    await render(<VoiceBars active level={0.6} reduceMotion={false} />);
    expect(screen.getAllByTestId(/^voice-bar-\d+$/, { hidden: true })).toHaveLength(10);
    await screen.unmount();
    await render(<VoiceBars active level={null} reduceMotion />);
    expect(screen.getAllByTestId(/^voice-bar-\d+$/, { hidden: true })).toHaveLength(10);
  });
});
