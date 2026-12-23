import type { ThemeScheme } from "./tokens";

/** Screens with a dark background in both themes. */
export const DARK_SCREENS = ["/scan", "/bill"];

/** Status bar content colour: light icons on dark backgrounds, dark icons otherwise. */
export function statusBarStyleFor(pathname: string, scheme: ThemeScheme): "light" | "dark" {
  return DARK_SCREENS.includes(pathname) || scheme === "dark" ? "light" : "dark";
}
