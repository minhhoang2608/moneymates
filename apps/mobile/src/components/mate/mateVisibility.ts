/** Camera and voice screens, onboarding and the modal forms: the Mate button would cover their controls. */
const HIDDEN_PREFIXES = ["/onboarding", "/scan", "/bill", "/voice", "/transaction/new", "/group/edit"];

function matches(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export function shouldShowMateButton(pathname: string, keyboardOpen: boolean): boolean {
  if (keyboardOpen) return false;
  return !HIDDEN_PREFIXES.some((p) => matches(pathname, p));
}
