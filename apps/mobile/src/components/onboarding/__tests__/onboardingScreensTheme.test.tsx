import { fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import OnboardingAccountScreen from "../../../../app/onboarding/account";
import OnboardingAppsScreen from "../../../../app/onboarding/apps";
import OnboardingProfileScreen from "../../../../app/onboarding/index";
import { useOnboardingDraft } from "@/stores/onboardingDraft";
import { brand, darkColors, lightColors, pastels } from "@/theme/tokens";

jest.mock("react-native-svg", () => {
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
    useOnboardingDraft.getState().reset();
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

  it("account: the note is a primarySoft card with the QR icon before its text", async () => {
    await render(<OnboardingAccountScreen />);
    expect(flat("onb-account-note")).toEqual(
      expect.objectContaining({ backgroundColor: c.primarySoft, borderRadius: 14, flexDirection: "row" }),
    );
    const [icon, text] = screen.getByTestId("onb-account-note").children as { props: Record<string, unknown> }[];
    expect(icon.props).toEqual(expect.objectContaining({ testID: "svg-icon", stroke: c.primary }));
    expect(StyleSheet.flatten(text.props.style as object)).toEqual(expect.objectContaining({ color: c.primary }));
  });

  it("account: the picked bank shows its 28 px tile before the name", async () => {
    await render(<OnboardingAccountScreen />);
    expect(screen.queryByTestId("onb-account-bank-tile")).toBeNull();
    await fireEvent.press(screen.getByTestId("onb-account-bank"));
    await fireEvent.press(await screen.findByTestId("bank-option-TPB"));
    const tile = scheme === "dark" ? pastels.dark.violet : { bg: "#F3E8FF", fg: "#6B2FB3" };
    expect(flat("onb-account-bank-tile")).toEqual(
      expect.objectContaining({ width: 28, height: 28, borderRadius: 10, backgroundColor: tile.bg }),
    );
    expect(StyleSheet.flatten(screen.getByText("TP").props.style).color).toBe(tile.fg);
    const field = within(screen.getByTestId("onb-account-bank"));
    expect(field.getByText("TPBank")).toBeTruthy();
  });
});
