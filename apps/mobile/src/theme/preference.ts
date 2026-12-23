import type { ThemeScheme } from "./tokens";

export type ThemePreference = "light" | "dark" | "auto";

export const THEME_PREFERENCES: ThemePreference[] = ["light", "dark", "auto"];

export const DEFAULT_THEME_PREFERENCE: ThemePreference = "auto";

/** Unknown or invalid values fall back to "auto". */
export function normalizeThemePreference(v: unknown): ThemePreference {
  return THEME_PREFERENCES.find((p) => p === v) ?? DEFAULT_THEME_PREFERENCE;
}

/** "auto" follows the phone; an unknown system scheme reads as light. */
export function resolveScheme(pref: ThemePreference, system: ThemeScheme | null | undefined): ThemeScheme {
  if (pref === "light" || pref === "dark") return pref;
  return system === "dark" ? "dark" : "light";
}
