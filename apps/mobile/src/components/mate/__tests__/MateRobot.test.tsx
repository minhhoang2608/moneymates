import { render } from "@testing-library/react-native";

import { MateRobot } from "../MateRobot";

const mockRepeat = jest.fn((a: unknown) => a);
const mockCancel = jest.fn();
jest.mock("react-native-reanimated", () => ({
  ...require("../../../../jest.reanimated-mock"),
  withRepeat: (a: unknown) => mockRepeat(a),
  cancelAnimation: (v: unknown) => mockCancel(v),
}));

beforeEach(() => {
  mockRepeat.mockClear();
  mockCancel.mockClear();
});

describe("MateRobot", () => {
  it("starts the loops when active", async () => {
    await render(<MateRobot size={40} active />);
    expect(mockRepeat).toHaveBeenCalledTimes(2);
  });
  it("starts nothing when inactive and cancels when it turns inactive", async () => {
    const view = await render(<MateRobot size={40} active />);
    mockCancel.mockClear();
    mockRepeat.mockClear();
    await view.rerender(<MateRobot size={40} active={false} />);
    expect(mockCancel).toHaveBeenCalled();
    expect(mockRepeat).not.toHaveBeenCalled();
  });
});
