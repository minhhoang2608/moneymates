/** Camera screens, onboarding and the modals/sheets that sit above the page. */
const HIDDEN_PREFIXES = ["/onboarding", "/scan", "/bill", "/transaction/new", "/group/edit"];

function matches(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export function shouldShowMateButton(pathname: string, keyboardOpen: boolean): boolean {
  if (keyboardOpen) return false;
  return !HIDDEN_PREFIXES.some((p) => matches(pathname, p));
}
