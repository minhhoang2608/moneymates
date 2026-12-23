import { StyleSheet } from "react-native";
import { render, screen } from "@testing-library/react-native";

import { OnboardingStep } from "@/components/onboarding/OnboardingStep";
import { PermissionsStep } from "@/components/onboarding/PermissionsStep";
import { brand, darkColors, lightColors } from "@/theme/tokens";

jest.mock("react-native-svg", () => {
  const React = require("react");
  const { View } = require("react-native");
  const box = ({ children }: { children?: React.ReactNode }) => <View>{children}</View>;
  return {
    __esModule: true,
    default: box,
    Defs: box,
    LinearGradient: box,
    Rect: box,
    Path: box,
    Circle: box,
    G: box,
    Line: box,
    Polyline: box,
    Stop: (props: { stopColor: string }) => <View testID="svg-stop" {...props} />,
  };
});

let mockScheme: "light" | "dark" = "light";
jest.mock("@/theme/ThemeProvider", () => ({ useTheme: () => require("@/theme/tokens").tokensFor(mockScheme) }));

const flat = (id: string) => StyleSheet.flatten(screen.getByTestId(id, { includeHiddenElements: true }).props.style);

describe.each([
  ["light", lightColors],
  ["dark", darkColors],
] as const)("onboarding shell in %s", (scheme, c) => {
  beforeEach(() => {
    mockScheme = scheme;
  });

  it("OnboardingStep follows the theme tokens", async () => {
    await render(
      <OnboardingStep step={2} onNext={jest.fn()} onSkip={jest.fn()} testID="shell">
        {null}
      </OnboardingStep>,
    );
    expect(flat("shell").backgroundColor).toBe(c.background);
    expect(flat("onb-bar-off-3").backgroundColor).toBe(c.border);
    expect(screen.getByTestId("onb-bar-on-2", { includeHiddenElements: true })).toBeTruthy();
    const stops = screen.getAllByTestId("svg-stop").map((s) => s.props.stopColor);
    expect(stops).toContain(brand.gradient.from);
    expect(stops).toContain(brand.gradient.to);
    expect(screen.getByText("Để sau").props.style).toEqual(expect.objectContaining({ color: c.primary }));
  });

  it("PermissionsStep follows the theme tokens", async () => {
    await render(<PermissionsStep onNext={jest.fn()} onSkip={jest.fn()} />);
    expect(flat("onboarding-permissions").backgroundColor).toBe(c.background);
    expect(flat("perm-bar-off-3").backgroundColor).toBe(c.border);
    expect(screen.getByTestId("perm-bar-on-0", { includeHiddenElements: true })).toBeTruthy();
    const stops = screen.getAllByTestId("svg-stop").map((s) => s.props.stopColor);
    expect(stops).toContain(brand.gradient.from);
    expect(stops).toContain(brand.gradient.to);
    expect(flat("perm-next")).toEqual(expect.objectContaining({ height: 54, borderRadius: 14 }));
    expect(screen.getByText("Tiếp tục").props.style).toEqual(expect.objectContaining({ color: c.onPrimary }));
    expect(screen.getByText("Để sau").props.style).toEqual(expect.objectContaining({ color: c.primary }));
  });
});
