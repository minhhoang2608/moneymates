import type { BottomBarRoute } from "./BottomBar";

/** Routes that cover the whole screen (onboarding) or open as sheets/modals above the bar. */
const HIDDEN_PREFIXES = ["/onboarding", "/transaction/new", "/scan", "/group/edit"];

function matches(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export function shouldShowBottomBar(pathname: string, keyboardOpen: boolean): boolean {
  if (keyboardOpen) return false;
  return !HIDDEN_PREFIXES.some((p) => matches(pathname, p));
}

/** The tab to highlight for a path. Deeper pages keep the last used tab, passed as `fallback`. */
export function activeRouteFor(pathname: string, fallback: BottomBarRoute): BottomBarRoute {
  if (pathname === "/" || pathname === "/index") return "index";
  if (matches(pathname, "/history")) return "history";
  if (matches(pathname, "/groups")) return "groups";
  if (matches(pathname, "/profile")) return "profile";
  return fallback;
}

export function isTabPath(pathname: string): boolean {
  return ["/", "/index", "/history", "/groups", "/profile"].includes(pathname);
}
