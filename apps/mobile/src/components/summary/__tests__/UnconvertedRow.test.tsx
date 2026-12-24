import { fireEvent, render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import { RepositoriesProvider } from "@/db/RepositoriesProvider";
import type { AnyDb } from "@/db/seed";
import { openTestDb } from "@/db/testing/testDb";
import { UnconvertedRow } from "@/components/summary/UnconvertedRow";
import { useThemeStore } from "@/stores/theme";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { tokensFor, type ThemeScheme } from "@/theme/tokens";

jest.mock("@expo-google-fonts/inter", () => ({ useFonts: () => [true, null] }));

const groups = new Map([
  ["a", "New York"],
  ["b", "Seoul"],
]);
const items = [
  { groupId: "a", currency: "USD", amount: 12_000 },
  { groupId: "b", currency: "USD", amount: 500 },
];

const db = () => openTestDb().db as unknown as AnyDb;
const wrap = (ui: React.ReactNode) => (
  <RepositoriesProvider db={db()}>
    <ThemeProvider>{ui}</ThemeProvider>
  </RepositoriesProvider>
);

afterEach(() => useThemeStore.setState({ preference: "auto", hydrated: false }));

describe.each<ThemeScheme>(["light", "dark"])("UnconvertedRow in the %s theme (#896)", (scheme) => {
  const { colors } = tokensFor(scheme);
  const setup = async (onPress = jest.fn()) => {
    useThemeStore.setState({ preference: scheme, hydrated: true });
    await render(wrap(<UnconvertedRow items={items} groups={groups} onPress={onPress} />));
    return onPress;
  };

  it("shows the summed amount, the group names and the action with theme colours", async () => {
    await setup();
    expect(screen.getByText("Chưa quy đổi: 125,00 USD")).toBeTruthy();
    expect(screen.getByText("New York, Seoul · chưa cộng vào số trên")).toBeTruthy();
    expect(screen.getByText("Thêm tỷ giá ›")).toBeTruthy();
    const row = StyleSheet.flatten(screen.getByTestId("unconverted-row").props.style);
    expect(row).toMatchObject({ backgroundColor: colors.surface, borderColor: colors.border, minHeight: 52 });
    expect(StyleSheet.flatten(screen.getByTestId("unconverted-row-action").props.style).color).toBe(colors.primary);
  });

  it("presses with the group holding the largest amount", async () => {
    const onPress = await setup();
    await fireEvent.press(screen.getByTestId("unconverted-row"));
    expect(onPress).toHaveBeenCalledWith("a");
  });
});

it("renders nothing without items", async () => {
  await render(wrap(<UnconvertedRow items={[]} groups={groups} onPress={jest.fn()} />));
  expect(screen.queryByTestId("unconverted-row")).toBeNull();
});
