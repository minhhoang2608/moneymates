import { shouldShowMateButton } from "../mateVisibility";

describe("shouldShowMateButton", () => {
  it.each(["/", "/history", "/groups", "/profile", "/group/abc", "/group/summary", "/settings", "/group/edit"])(
    "shows on %s",
    (p) => expect(shouldShowMateButton(p, false)).toBe(true),
  );
  it.each(["/onboarding", "/onboarding/apps", "/scan", "/bill", "/voice", "/transaction/new"])("hides on %s", (p) =>
    expect(shouldShowMateButton(p, false)).toBe(false),
  );
  it("hides while the keyboard is open", () => expect(shouldShowMateButton("/", true)).toBe(false));
});
