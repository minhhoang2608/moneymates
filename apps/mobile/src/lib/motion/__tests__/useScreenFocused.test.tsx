import { renderHook } from "@testing-library/react-native";

import { useScreenFocused } from "../useScreenFocused";

let mockFocused: boolean | "none" = true;
jest.mock("expo-router", () => ({
  useIsFocused: () => {
    if (mockFocused === "none") throw new Error("Couldn't find a navigation object");
    return mockFocused;
  },
}));

describe("useScreenFocused", () => {
  it("is true outside a navigator", async () => {
    mockFocused = "none";
    const { result } = await renderHook(() => useScreenFocused());
    expect(result.current).toBe(true);
  });
  it("follows the screen focus", async () => {
    mockFocused = false;
    const { result, rerender } = await renderHook(() => useScreenFocused());
    expect(result.current).toBe(false);
    mockFocused = true;
    await rerender({});
    expect(result.current).toBe(true);
  });
});
