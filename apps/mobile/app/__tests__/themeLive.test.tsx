import { StyleSheet, useColorScheme } from "react-native";
import { render, screen } from "@testing-library/react-native";

import { useThemedStyles } from "@/theme/useThemedStyles";
import { ThemeProvider, type Theme } from "@/theme/ThemeProvider";
import { darkColors, lightColors } from "@/theme/tokens";
import { View } from "react-native";

jest.mock("@/db/RepositoriesProvider", () => ({
  useRepositories: () => ({
    preferences: { getThemePreference: async () => "auto", setThemePreference: async () => {} },
  }),
}));
jest.mock("react-native/Libraries/Utilities/useColorScheme", () => ({ default: jest.fn(), __esModule: true }));

const makeStyles = ({ colors }: Theme) => StyleSheet.create({ root: { backgroundColor: colors.background } });
function Probe() {
  const styles = useThemedStyles(makeStyles);
  return <View testID="root" style={styles.root} />;
}

describe("themed screens follow the system scheme live", () => {
  it("switches the root background from light to dark without remounting", async () => {
    const mocked = jest.requireMock("react-native/Libraries/Utilities/useColorScheme").default as jest.Mock;
    mocked.mockReturnValue("light");
    void useColorScheme;
    const ui = () => (
      <ThemeProvider>
        <Probe />
      </ThemeProvider>
    );
    const view = await render(ui());
    const node = screen.getByTestId("root");
    expect(StyleSheet.flatten(node.props.style).backgroundColor).toBe(lightColors.background);
    mocked.mockReturnValue("dark");
    await view.rerender(ui());
    expect(screen.getByTestId("root")).toBe(node);
    expect(StyleSheet.flatten(screen.getByTestId("root").props.style).backgroundColor).toBe(darkColors.background);
  });
});
