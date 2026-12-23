import { statusBarStyleFor } from "../statusBar";

describe("statusBarStyleFor", () => {
  it("uses light content in dark theme and dark content in light theme", () => {
    expect(statusBarStyleFor("/", "dark")).toBe("light");
    expect(statusBarStyleFor("/", "light")).toBe("dark");
  });

  it("keeps light content on the camera screens in both themes", () => {
    for (const path of ["/scan", "/bill"]) {
      expect(statusBarStyleFor(path, "light")).toBe("light");
      expect(statusBarStyleFor(path, "dark")).toBe("light");
    }
  });
});
