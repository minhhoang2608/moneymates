import { StyleSheet } from "react-native";
import { fireEvent, render, screen, within } from "@testing-library/react-native";

import { OnboardingStep } from "@/components/onboarding/OnboardingStep";
import { PermissionsStep } from "@/components/onboarding/PermissionsStep";
import { brand, darkColors, lightColors, pastels } from "@/theme/tokens";

jest.mock("react-native-svg", () => {
  const React = require("react");
  const { View } = require("react-native");
  const box = ({ children }: { children?: React.ReactNode }) => <View>{children}</View>;
  return {
    __esModule: true,
    default: ({ children, stroke }: { children?: React.ReactNode; stroke?: string }) => (
      <View testID="svg-icon" {...{ stroke }}>
        {children}
      </View>
    ),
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
    await render(<PermissionsStep onNext={jest.fn()} onSkip={jest.fn()} onBack={jest.fn()} />);
    expect(flat("onboarding-permissions").backgroundColor).toBe(c.background);
    expect(flat("onb-bar-off-4").backgroundColor).toBe(c.border);
    expect(screen.getByTestId("onb-bar-on-3", { includeHiddenElements: true })).toBeTruthy();
    const stops = screen.getAllByTestId("svg-stop").map((s) => s.props.stopColor);
    expect(stops).toContain(brand.gradient.from);
    expect(stops).toContain(brand.gradient.to);
    expect(flat("perm-next")).toEqual(expect.objectContaining({ height: 54, borderRadius: 14 }));
    expect(screen.getByText("Tiếp tục").props.style).toEqual(expect.objectContaining({ color: c.onPrimary }));
    expect(screen.getByText("Để sau").props.style).toEqual(expect.objectContaining({ color: c.primary }));
    for (const id of ["camera", "photos", "microphone"]) {
      expect(flat(`perm-icon-${id}`).backgroundColor).toBe(pastels[scheme].green.bg);
    }
    const strokes = ["camera", "photos", "microphone"].map(
      (id) => within(screen.getByTestId(`perm-icon-${id}`)).getByTestId("svg-icon").props.stroke,
    );
    expect(strokes).toEqual([pastels[scheme].green.fg, pastels[scheme].green.fg, pastels[scheme].green.fg]);
  });

  it("step 1 has an empty left slot, the later steps a 44 × 44 Quay lại", async () => {
    const onBack = jest.fn();
    const shell = (step: 1 | 2, back?: () => void) => (
      <OnboardingStep step={step} onNext={jest.fn()} onSkip={jest.fn()} onBack={back}>
        {null}
      </OnboardingStep>
    );
    const { rerender } = await render(shell(1));
    expect(screen.queryByLabelText("Quay lại")).toBeNull();
    await rerender(shell(2, onBack));
    const button = screen.getByLabelText("Quay lại");
    expect(StyleSheet.flatten(button.props.style)).toEqual(expect.objectContaining({ width: 44, height: 44 }));
    expect(within(button).getByTestId("svg-icon").props.stroke).toBe(c.text);
    await fireEvent.press(button);
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});
