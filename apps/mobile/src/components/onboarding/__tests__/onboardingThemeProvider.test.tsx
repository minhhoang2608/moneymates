import { act, render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import { OnboardingStep } from "@/components/onboarding/OnboardingStep";
import { RepositoriesProvider } from "@/db/RepositoriesProvider";
import type { AnyDb } from "@/db/seed";
import { openTestDb } from "@/db/testing/testDb";
import { useThemeStore } from "@/stores/theme";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { darkColors, lightColors } from "@/theme/tokens";

jest.mock("react-native-svg", () => {
  const { View } = require("react-native");
  const box = ({ children }: { children?: React.ReactNode }) => <View>{children}</View>;
  return { __esModule: true, default: box, Defs: box, LinearGradient: box, Rect: box, Stop: box };
});

let mockSystem: "light" | "dark" = "light";
jest.mock("react-native/Libraries/Utilities/useColorScheme", () => ({ __esModule: true, default: () => mockSystem }));

const bg = () =>
  StyleSheet.flatten(screen.getByTestId("shell", { includeHiddenElements: true }).props.style).backgroundColor;

async function mount() {
  const { db } = openTestDb();
  await render(
    <RepositoriesProvider db={db as unknown as AnyDb}>
      <ThemeProvider>
        <OnboardingStep step={1} onNext={jest.fn()} onSkip={jest.fn()} testID="shell">
          {null}
        </OnboardingStep>
      </ThemeProvider>
    </RepositoriesProvider>,
  );
}

beforeEach(() => {
  useThemeStore.setState({ preference: "auto", hydrated: true });
});

it("the onboarding background follows the Sáng/Tối/Tự động preference", async () => {
  mockSystem = "dark";
  await mount();
  expect(bg()).toBe(darkColors.background); // Tự động + dark system

  await act(async () => useThemeStore.getState().setPreference("light"));
  expect(bg()).toBe(lightColors.background); // Sáng wins over the dark system

  mockSystem = "light";
  await act(async () => useThemeStore.getState().setPreference("dark"));
  expect(bg()).toBe(darkColors.background); // Tối wins over the light system

  await act(async () => useThemeStore.getState().setPreference("auto"));
  expect(bg()).toBe(lightColors.background); // back to the system scheme
});
