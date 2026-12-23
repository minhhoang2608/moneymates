import { fireEvent, render, screen } from "@testing-library/react-native";
import { readdirSync, readFileSync, statSync } from "fs";
import { join } from "path";
import { StyleSheet } from "react-native";

import { PillSwitch } from "@/components/PillSwitch";
import { useThemeStore } from "@/stores/theme";
import { RepositoriesProvider } from "@/db/RepositoriesProvider";
import type { AnyDb } from "@/db/seed";
import { openTestDb } from "@/db/testing/testDb";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { tokensFor } from "@/theme/tokens";

jest.mock("@/db/client", () => ({ db: {} }));

const renderSwitch = async (scheme: "light" | "dark", props: Partial<Parameters<typeof PillSwitch>[0]> = {}) => {
  useThemeStore.setState({ preference: scheme, hydrated: true });
  const onValueChange = jest.fn();
  const db = openTestDb().db as unknown as AnyDb;
  await render(
    <RepositoriesProvider db={db}>
      <ThemeProvider>
        <PillSwitch testID="sw" accessibilityLabel="Bật" value={false} onValueChange={onValueChange} {...props} />
      </ThemeProvider>
    </RepositoriesProvider>,
  );
  return onValueChange;
};
const track = () => StyleSheet.flatten(screen.getByTestId("sw").props.style);

describe("PillSwitch", () => {
  it("off, light: switchOff track, white knob, no gradient", async () => {
    await renderSwitch("light");
    expect(track().backgroundColor).toBe("#D5D9DF");
    expect(track()).toMatchObject({ width: 48, height: 28 });
    expect(StyleSheet.flatten(screen.getByTestId("pill-switch-knob").props.style).backgroundColor).toBe("#FFFFFF");
    expect(screen.queryByTestId("pill-switch-gradient")).toBeNull();
  });

  it("off, dark: dark switchOff track, not the card surface", async () => {
    await renderSwitch("dark");
    const dark = tokensFor("dark").colors;
    expect(track().backgroundColor).toBe(dark.switchOff);
    expect(track().backgroundColor).not.toBe(dark.surface);
    expect(StyleSheet.flatten(screen.getByTestId("pill-switch-knob").props.style).backgroundColor).toBe("#FFFFFF");
  });

  it("on: brand gradient track", async () => {
    await renderSwitch("light", { value: true });
    expect(screen.getByTestId("pill-switch-gradient")).toBeTruthy();
  });

  it("press toggles and exposes switch semantics", async () => {
    const onValueChange = await renderSwitch("light");
    const sw = screen.getByTestId("sw");
    expect(sw.props.accessibilityRole).toBe("switch");
    expect(sw.props.accessibilityState).toMatchObject({ checked: false, disabled: false });
    await fireEvent.press(sw);
    expect(onValueChange).toHaveBeenCalledWith(true);
  });

  it("disabled does not fire", async () => {
    const onValueChange = await renderSwitch("light", { disabled: true });
    await fireEvent.press(screen.getByTestId("sw"));
    expect(onValueChange).not.toHaveBeenCalled();
    expect(screen.getByTestId("sw").props.accessibilityState.disabled).toBe(true);
  });

  it("no screen uses the native Switch", () => {
    const hits: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        if (name === "node_modules" || name === "__tests__") continue;
        const path = join(dir, name);
        if (statSync(path).isDirectory()) walk(path);
        else if (/\.tsx?$/.test(name)) {
          const src = readFileSync(path, "utf8");
          if (/import\s*\{[^}]*\bSwitch\b[^}]*\}\s*from\s*"react-native"/.test(src)) hits.push(path);
        }
      }
    };
    walk(join(__dirname, "../../../app"));
    walk(join(__dirname, "../.."));
    expect(hits).toEqual([]);
  });
});
