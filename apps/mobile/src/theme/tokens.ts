/** v1.1 design tokens, copied from docs/design/README.md. Components read the active set via `useTheme()`. */
export type ThemeScheme = "light" | "dark";

export type ThemeColors = {
  background: string;
  surface: string;
  text: string;
  textMuted: string;
  primary: string;
  primarySoft: string;
  primarySoft2: string;
  border: string;
  divider: string;
  segmentBg: string;
  /** Fill of a locked input (FxCurrencyEditLocked). */
  fieldDisabled: string;
  neutral: string;
  /** Track of a switch that is off. */
  switchOff: string;
  danger: string;
  warningBg: string;
  warningText: string;
  /** Text on the brand gradient and on filled buttons. */
  onPrimary: string;
  /** Filled delete button, white text in both themes. */
  dangerFill: string;
  /** Outline of the red delete button (TxnDetail board). */
  dangerBorder: string;
  /** Blue "Sửa" swipe action, from the History boards. */
  editActionBg: string;
  editActionText: string;
};

export const lightColors: ThemeColors = {
  background: "#F6FAFD",
  surface: "#FFFFFF",
  text: "#111827",
  textMuted: "#5B6472",
  primary: "#08705F",
  primarySoft: "#DDF6EC",
  primarySoft2: "#C2EEDD",
  border: "#E1E9F1",
  divider: "#ECF1F6",
  segmentBg: "#E9ECF0",
  fieldDisabled: "#F1F3F5",
  neutral: "#A5ABB5",
  switchOff: "#D5D9DF",
  danger: "#B3261E",
  warningBg: "#FFF1C2",
  warningText: "#6B3D00",
  onPrimary: "#FFFFFF",
  dangerFill: "#B3261E",
  dangerBorder: "#F1C4C0",
  editActionBg: "#DDEBFF",
  editActionText: "#1874C7",
};

export const darkColors: ThemeColors = {
  background: "#0F1726",
  surface: "#1A2436",
  text: "#F1F5FB",
  textMuted: "#A9B5C7",
  primary: "#6FE0C2",
  primarySoft: "#143A35",
  primarySoft2: "#1B4A42",
  border: "#2C3A51",
  divider: "#263349",
  segmentBg: "#0F1726",
  fieldDisabled: "#0F1726",
  neutral: "#8592A6",
  switchOff: "#8592A6",
  danger: "#FFA29A",
  warningBg: "#40371A",
  warningText: "#FFDF9A",
  onPrimary: "#FFFFFF",
  dangerFill: "#B3261E",
  dangerBorder: "#47292A",
  editActionBg: "#1B3156",
  editActionText: "#8FC4FF",
};

/** The same in both themes, with white text. */
export const brand = {
  gradient: { from: "#00836B", to: "#3E63E6", angle: 135 },
  mateGradient: { from: "#00A284", to: "#3E63E6" },
  mateFace: "#10264F",
  mateMint: "#8CF0D2",
  mateAntenna: "#FFC27A",
} as const;

/** QR codes are scanned by other apps, so they stay black on white in both themes. */
export const QR_INK = "#000000";
export const QR_PAPER = "#FFFFFF";

/** Round close button on a gradient header, the same in both themes. */
export const headerButton = "rgba(9,30,66,0.30)";
/** Tab that is not selected on a gradient header. */
export const headerTab = "rgba(255,255,255,0.16)";
/** "Mặc định" badge on the gradient account card (Profile and DarkProfile boards), the same in both themes. */
export const badgeOnGradient = "rgba(255,255,255,0.18)";
/** Row icon colours of Hồ sơ (Profile.dc.html / DarkProfile.dc.html). The onboarding row uses `colors.primary`. */
export const profileRowIcons: Record<ThemeScheme, { bank: string; categories: string; settings: string }> = {
  light: { bank: "#1874C7", categories: "#C2540A", settings: "#7A4FD0" },
  dark: { bank: "#8FC4FF", categories: "#FFB784", settings: "#C3ABFF" },
};

/** Dim layer behind the "+" arc menu (PlusMenu board), the same in both themes. */
export const scrim = "rgba(9,16,32,0.82)";

/** Backdrop behind bottom sheets and popups (AnimatedSheet), the same in both themes. */
export const sheetScrim = "rgba(0,0,0,0.4)";
export const popupScrim = "rgba(0,0,0,0.6)";

export type PastelName = "green" | "blue" | "violet" | "orange" | "yellow" | "pink" | "red" | "sky" | "sand";
export type PastelPair = { bg: string; fg: string };
export type Pastels = Record<PastelName, PastelPair>;

export const pastels: Record<ThemeScheme, Pastels> = {
  light: {
    green: { bg: "#DDF6EC", fg: "#08705F" },
    blue: { bg: "#DDEBFF", fg: "#0B4F8A" },
    violet: { bg: "#E8E4FF", fg: "#5B3BB5" },
    orange: { bg: "#FFE8D6", fg: "#8A3F00" },
    yellow: { bg: "#FFF1C2", fg: "#6B3D00" },
    pink: { bg: "#FFE1EC", fg: "#9D174D" },
    red: { bg: "#FFE1DE", fg: "#A3161A" },
    sky: { bg: "#DDF3FB", fg: "#075985" },
    sand: { bg: "#F6E7D8", fg: "#6B4423" },
  },
  dark: {
    green: { bg: "#143A35", fg: "#6FE0C2" },
    blue: { bg: "#1B3156", fg: "#A9D2FF" },
    violet: { bg: "#2B2A55", fg: "#CDBBFF" },
    orange: { bg: "#45301F", fg: "#FFC79A" },
    yellow: { bg: "#40371A", fg: "#FFDF9A" },
    pink: { bg: "#442436", fg: "#FFB0CF" },
    red: { bg: "#47292A", fg: "#FFB3AD" },
    sky: { bg: "#17384A", fg: "#A5E3FF" },
    sand: { bg: "#40331F", fg: "#F0CFAE" },
  },
};

/** Chart bars: Lưu trú, Ăn uống, Di chuyển, then the fourth series; `neutral` covers the rest. */
export const chartColors = ["#7A4FD0", "#00A284", "#E98A3C", "#1874C7"] as const;

/** Member avatars after "Tôi" (which uses the gradient), with white letters. */
export const memberColors = ["#1874C7", "#C2540A", "#7A4FD0"] as const;

export type ThemeTokens = { scheme: ThemeScheme; colors: ThemeColors; pastels: Pastels };

export function tokensFor(scheme: ThemeScheme): ThemeTokens {
  return { scheme, colors: scheme === "dark" ? darkColors : lightColors, pastels: pastels[scheme] };
}

/** Camera screens (scan, bill) stay dark in both themes (Scan design). */
export const camera = {
  bg: "#1B1F24",
  accent: "#3DD6B0",
  text: "#FFFFFF",
  muted: "#D5D9DF",
  scrim: "#000000",
  scrimOpacity: 0.65,
  danger: "#B3261E",
  round: "rgba(255,255,255,0.14)",
  galleryBg: "rgba(255,255,255,0.08)",
  galleryBorder: "rgba(255,255,255,0.3)",
  receipt: "#FBFAF6",
  receiptInk: "#2B2F36",
  receiptLine: "#D5D9DF",
} as const;
