import { activeRouteFor, shouldShowBottomBar } from "../bottomBarVisibility";

describe("shouldShowBottomBar", () => {
  it.each([
    "/",
    "/history",
    "/groups",
    "/profile",
    "/settings",
    "/stats",
    "/categories",
    "/group/abc",
    "/transaction/xyz",
    "/voice",
    "/bill",
    "/pay-confirm",
    "/group/edit",
    "/scan",
  ])("shows on %s", (p) => expect(shouldShowBottomBar(p, false)).toBe(true));
  it.each(["/onboarding", "/onboarding/apps", "/transaction/new"])("hides on %s", (p) =>
    expect(shouldShowBottomBar(p, false)).toBe(false),
  );
  it("hides while the keyboard is open", () => expect(shouldShowBottomBar("/", true)).toBe(false));
});

describe("activeRouteFor", () => {
  it("maps tab paths and keeps the last tab on deeper pages", () => {
    expect(activeRouteFor("/", "groups")).toBe("index");
    expect(activeRouteFor("/history", "index")).toBe("history");
    expect(activeRouteFor("/groups", "index")).toBe("groups");
    expect(activeRouteFor("/profile", "index")).toBe("profile");
    expect(activeRouteFor("/settings", "profile")).toBe("profile");
  });
});
