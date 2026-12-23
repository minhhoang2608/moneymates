import type { PastelName, PastelPair, ThemeTokens } from "../../theme/tokens";

export function formatAccountNo(no: string): string {
  return no.replace(/\s+/g, "").replace(/(.{4})(?=.)/g, "$1 ");
}

/** Banks with their own tile colour in the design (BankAccounts). */
const TONES: Record<string, PastelName> = { TCB: "red", TPB: "violet" };

/** Colours of a bank's tile in the active theme; neutral for the other banks. */
export function bankTileColors(code: string, theme: ThemeTokens): PastelPair {
  const tone = TONES[code];
  return tone ? theme.pastels[tone] : { bg: theme.colors.background, fg: theme.colors.textMuted };
}
