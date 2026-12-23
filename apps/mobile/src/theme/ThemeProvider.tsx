import { createContext, useCallback, useContext, useEffect, useMemo, type ReactNode } from "react";
import { useColorScheme } from "react-native";

import { useRepositories } from "@/db/RepositoriesProvider";
import { useThemeStore } from "@/stores/theme";
import { resolveScheme, type ThemePreference } from "./preference";
import { tokensFor, type ThemeScheme, type ThemeTokens } from "./tokens";

export type Theme = ThemeTokens & {
  preference: ThemePreference;
  setPreference: (pref: ThemePreference) => void;
};

const ThemeContext = createContext<Theme | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const { preferences } = useRepositories();
  const system = useColorScheme();
  const preference = useThemeStore((s) => s.preference);

  useEffect(() => {
    let alive = true;
    preferences
      .getThemePreference()
      .then((p) => {
        // A choice made before the load finished wins over the stored value.
        if (alive && !useThemeStore.getState().hydrated) useThemeStore.getState().hydrate(p);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [preferences]);

  const setPreference = useCallback(
    (pref: ThemePreference) => {
      useThemeStore.getState().setPreference(pref);
      void preferences.setThemePreference(pref).catch(() => {});
    },
    [preferences],
  );

  const scheme: ThemeScheme = resolveScheme(
    preference,
    system === "dark" ? "dark" : system === "light" ? "light" : null,
  );
  const value = useMemo<Theme>(
    () => ({ ...tokensFor(scheme), preference, setPreference }),
    [scheme, preference, setPreference],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): Theme {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used inside <ThemeProvider>");
  return ctx;
}
