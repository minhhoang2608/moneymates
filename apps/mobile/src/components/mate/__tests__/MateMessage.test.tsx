import { render, screen } from "@testing-library/react-native";

import { tokensFor } from "@/theme/tokens";

import { MateMessage } from "../MateMessage";

let mockScheme: "light" | "dark" = "light";
jest.mock("@/theme/ThemeProvider", () => ({ useTheme: () => require("@/theme/tokens").tokensFor(mockScheme) }));

describe.each(["light", "dark"] as const)("MateMessage in %s", (scheme) => {
  beforeEach(() => {
    mockScheme = scheme;
  });
  it("uses the theme surface and text colours for a Mate card", async () => {
    await render(<MateMessage message={{ id: 1, kind: "mate", text: "Xin chào" }} reduceMotion />);
    const c = tokensFor(scheme).colors;
    const card = screen.getByTestId("mate-msg-mate");
    expect(card).toHaveStyle({ backgroundColor: c.surface, borderColor: c.border });
    expect(screen.getByText("Xin chào")).toHaveStyle({ color: c.text });
  });
  it("renders the user bubble with on-primary text", async () => {
    await render(<MateMessage message={{ id: 2, kind: "user", text: "hi" }} reduceMotion />);
    expect(screen.getByText("hi")).toHaveStyle({ color: tokensFor(scheme).colors.onPrimary });
  });
});
