import { colors } from "../../theme";
import type { PastelName, PastelPair, ThemeTokens } from "../../theme/tokens";

export function formatAccountNo(no: string): string {
  return no.replace(/\s+/g, "").replace(/(.{4})(?=.)/g, "$1 ");
}

const TINTS: Record<string, { bg: string; fg: string }> = {
  TCB: { bg: colors.bankTcbBg, fg: colors.bankTcbFg },
  TPB: { bg: colors.bankTpbBg, fg: colors.bankTpbFg },
};

export function bankTint(code: string): { bg: string; fg: string } {
  return TINTS[code] ?? { bg: colors.background, fg: colors.textMuted };
}

/** Dark counterpart of the bank tints above (the design maps them to the pastel pairs). */
const DARK_TONES: Record<string, PastelName> = { TCB: "red", TPB: "violet" };

/** Colours of a bank's tile in the active theme. */
export function bankTileColors(code: string, theme: ThemeTokens): PastelPair {
  if (!(code in TINTS)) return { bg: theme.colors.background, fg: theme.colors.textMuted };
  return theme.scheme === "dark" ? theme.pastels[DARK_TONES[code]] : TINTS[code];
}
