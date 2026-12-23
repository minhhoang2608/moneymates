import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { Pressable, Text } from "react-native";

import { RepositoriesProvider } from "@/db/RepositoriesProvider";
import { createPreferencesRepository } from "@/db/repositories";
import type { AnyDb } from "@/db/seed";
import { openTestDb } from "@/db/testing/testDb";
import { useThemeStore } from "@/stores/theme";
import { ThemeProvider, useTheme } from "../ThemeProvider";
import { darkColors, lightColors } from "../tokens";

function Probe() {
  const t = useTheme();
  return (
    <>
      <Text testID="scheme">{t.scheme}</Text>
      <Text testID="pref">{t.preference}</Text>
      <Text testID="bg">{t.colors.background}</Text>
      <Pressable testID="set-dark" onPress={() => t.setPreference("dark")} />
    </>
  );
}

type Listener = (s: "light" | "dark") => void;
const listeners = new Set<Listener>();
let system: "light" | "dark" = "dark";
const emit = (s: "light" | "dark") => {
  system = s;
  listeners.forEach((l) => l(s));
};

jest.mock("react-native/Libraries/Utilities/useColorScheme", () => ({
  __esModule: true,
  default: () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const react = require("react") as typeof import("react");
    const [v, setV] = react.useState<"light" | "dark">(
      () => (globalThis as never as { __sys: "light" | "dark" }).__sys,
    );
    react.useEffect(() => {
      const g = globalThis as never as { __subs: Set<(s: "light" | "dark") => void> };
      g.__subs.add(setV);
      return () => void g.__subs.delete(setV);
    }, []);
    return v;
  },
}));

beforeEach(() => {
  useThemeStore.setState({ preference: "auto", hydrated: false });
  (globalThis as never as { __subs: unknown }).__subs = listeners;
});

async function mount(db = openTestDb().db as unknown as AnyDb) {
  await render(
    <RepositoriesProvider db={db}>
      <ThemeProvider>
        <Probe />
      </ThemeProvider>
    </RepositoriesProvider>,
  );
  return db;
}

it("AC1: follows the system scheme live when no preference is saved", async () => {
  system = "dark";
  (globalThis as never as { __sys: string }).__sys = system;
  await mount();
  expect(screen.getByTestId("scheme").children.join("")).toBe("dark");
  expect(screen.getByTestId("bg").children.join("")).toBe(darkColors.background);
  await act(async () => emit("light"));
  expect(screen.getByTestId("scheme").children.join("")).toBe("light");
  expect(screen.getByTestId("bg").children.join("")).toBe(lightColors.background);
});

it("AC2: a chosen preference applies at once and is saved", async () => {
  system = "light";
  (globalThis as never as { __sys: string }).__sys = system;
  const db = await mount();
  expect(screen.getByTestId("scheme").children.join("")).toBe("light");
  await fireEvent.press(screen.getByTestId("set-dark"));
  expect(screen.getByTestId("scheme").children.join("")).toBe("dark");
  await waitFor(async () => expect(await createPreferencesRepository(db).getThemePreference()).toBe("dark"));
});

it("AC2: loads the saved preference on start", async () => {
  system = "light";
  (globalThis as never as { __sys: string }).__sys = system;
  const { db } = openTestDb();
  await createPreferencesRepository(db as unknown as AnyDb).setThemePreference("dark");
  await mount(db as unknown as AnyDb);
  await waitFor(() => expect(screen.getByTestId("pref").children.join("")).toBe("dark"));
  expect(screen.getByTestId("scheme").children.join("")).toBe("dark");
});
