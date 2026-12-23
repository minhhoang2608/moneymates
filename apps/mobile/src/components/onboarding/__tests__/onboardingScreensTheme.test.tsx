import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import OnboardingAccountScreen from "../../../../app/onboarding/account";
import OnboardingAppsScreen from "../../../../app/onboarding/apps";
import OnboardingProfileScreen from "../../../../app/onboarding/index";
import { brand, darkColors, lightColors } from "@/theme/tokens";

jest.mock("react-native-svg", () => {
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
jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn(), replace: jest.fn() }) }));
jest.mock("@/db/RepositoriesProvider", () => ({
  useRepositories: () => ({
    profile: {
      getProfile: async () => ({ display_name: "Hoàng", avatar_uri: null }),
      setDisplayName: jest.fn(),
      setAvatar: jest.fn(),
    },
    bankAccounts: { getDefaultAccount: async () => null },
  }),
}));
jest.mock("@/api/bankApps", () => ({ usePayApps: () => require("@/lib/payConfirm/apps").PAY_APPS ?? [] }));
jest.mock("@/hooks/useEnabledPayApps", () => ({ useEnabledPayApps: () => ({ reorder: jest.fn() }) }));
jest.mock("@/lib/payConfirm/getInstalledPayApps", () => ({ getInstalledPayApps: async () => [] }));
jest.mock("@/hooks/useFinishOnboarding", () => ({ useFinishOnboarding: () => jest.fn() }));

const flat = (id: string) => StyleSheet.flatten(screen.getByTestId(id, { includeHiddenElements: true }).props.style);

describe.each([
  ["light", lightColors],
  ["dark", darkColors],
] as const)("onboarding screens in %s", (scheme, c) => {
  beforeEach(() => {
    mockScheme = scheme;
  });

  const expectShell = () => {
    const stops = screen.getAllByTestId("svg-stop").map((s) => s.props.stopColor);
    expect(stops).toContain(brand.gradient.from);
    expect(stops).toContain(brand.gradient.to);
  };

  it("profile: background, avatar tile, badge, input and focus ring come from tokens", async () => {
    await render(<OnboardingProfileScreen />);
    await waitFor(() => expect(screen.getByTestId("onb-name-input").props.value).toBe("Hoàng"));
    expect(flat("onboarding-profile").backgroundColor).toBe(c.background);
    expect(flat("onb-avatar")).toEqual(
      expect.objectContaining({ width: 112, height: 112, borderRadius: 56, backgroundColor: c.primarySoft }),
    );
    expect(flat("onb-avatar-badge")).toEqual(
      expect.objectContaining({ width: 36, height: 36, borderWidth: 3, borderColor: c.background }),
    );
    expectShell();
    expect(flat("onb-name-input")).toEqual(
      expect.objectContaining({ height: 52, borderRadius: 12, backgroundColor: c.surface, color: c.text }),
    );
    expect(flat("onb-name-ring").backgroundColor).toBeUndefined();
    await fireEvent(screen.getByTestId("onb-name-input"), "focus");
    expect(flat("onb-name-input").borderColor).toBe(c.primary);
    expect(flat("onb-name-ring").backgroundColor).toBe(c.primarySoft2);
    await fireEvent(screen.getByTestId("onb-name-input"), "blur");
    expect(flat("onb-name-ring").backgroundColor).toBeUndefined();
  });

  it("apps: background and search box come from tokens", async () => {
    await render(<OnboardingAppsScreen />);
    expect(flat("onboarding-apps").backgroundColor).toBe(c.background);
    expect(flat("onb-apps-search")).toEqual(
      expect.objectContaining({
        height: 44,
        borderRadius: 12,
        borderColor: c.border,
        backgroundColor: c.surface,
        color: c.text,
      }),
    );
    expectShell();
  });

  it("account: background and inputs come from tokens", async () => {
    await render(<OnboardingAccountScreen />);
    expect(flat("onboarding-account").backgroundColor).toBe(c.background);
    expect(flat("onb-account-no")).toEqual(
      expect.objectContaining({ height: 52, borderRadius: 12, borderColor: c.border, backgroundColor: c.surface }),
    );
    expectShell();
  });
});
