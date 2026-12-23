import { act, render } from "@testing-library/react-native";

import { MATE_IDLE_MS } from "@/lib/motion";

import { MateRobot } from "../MateRobot";

const mockSequence = jest.fn((...a: unknown[]) => a);
const mockCancel = jest.fn();
jest.mock("react-native-reanimated", () => ({
  ...require("../../../../jest.reanimated-mock"),
  withSequence: (...a: unknown[]) => mockSequence(...a),
  cancelAnimation: (v: unknown) => mockCancel(v),
}));

beforeEach(() => {
  jest.useFakeTimers();
  mockSequence.mockClear();
  mockCancel.mockClear();
});
afterEach(() => jest.useRealTimers());

describe("MateRobot", () => {
  it("animates nothing until the first burst, then one bob and one blink per burst", async () => {
    await render(<MateRobot size={40} active />);
    expect(mockSequence).not.toHaveBeenCalled();
    await act(async () => jest.advanceTimersByTime(MATE_IDLE_MS));
    expect(mockSequence).toHaveBeenCalledTimes(2);
    await act(async () => jest.advanceTimersByTime(MATE_IDLE_MS));
    expect(mockSequence).toHaveBeenCalledTimes(4);
  });
  it("schedules nothing when inactive and stops the bursts when it turns inactive or unmounts", async () => {
    const view = await render(<MateRobot size={40} active />);
    await view.rerender(<MateRobot size={40} active={false} />);
    expect(mockCancel).toHaveBeenCalled();
    await act(async () => jest.advanceTimersByTime(MATE_IDLE_MS * 2));
    expect(mockSequence).not.toHaveBeenCalled();
    await view.rerender(<MateRobot size={40} active />);
    await view.unmount();
    await act(async () => jest.advanceTimersByTime(MATE_IDLE_MS * 2));
    expect(mockSequence).not.toHaveBeenCalled();
  });
});
