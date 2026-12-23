/** Sizes of the amount pad. All of them shrink together when the sheet has little room. */
export type PadSizes = {
  /** Space above and below the amount block. */
  topPadding: number;
  topGap: number;
  valueFont: number;
  valueLine: number;
  padTop: number;
  key: number;
  keyGap: number;
  button: number;
};

export type PadLayout = PadSizes & { showTyped: boolean; paddingBottom: number };

/** The sizes of AddAmount.dc.html. */
const DESIGN: PadSizes = {
  topPadding: 15,
  topGap: 14,
  valueFont: 44,
  valueLine: 48,
  padTop: 10,
  key: 52,
  keyGap: 8,
  button: 52,
};
/** Everything you tap stays at 44. */
const SMALLEST: PadSizes = {
  topPadding: 6,
  topGap: 6,
  valueFont: 30,
  valueLine: 34,
  padTop: 6,
  key: 44,
  keyGap: 4,
  button: 44,
};

export const PILL_HEIGHT = 44;
export const TYPED_LINE = 17;
const KEY_ROWS = 4;
const MIN_BOTTOM = 12;

/** Height of the keys with "Tiếp tục", which never scrolls. */
export function padKeysHeight(s: PadSizes, paddingBottom: number): number {
  return s.padTop + KEY_ROWS * s.key + KEY_ROWS * s.keyGap + s.button + paddingBottom;
}

export function padHeight(l: PadLayout): number {
  const typed = l.showTyped ? TYPED_LINE + l.topGap : 0;
  return 2 * l.topPadding + typed + l.valueLine + l.topGap + PILL_HEIGHT + padKeysHeight(l, l.paddingBottom);
}

/** The largest pad that fits in `available`. "Bạn gõ …" goes first when even the smallest sizes don't fit. */
export function amountPadLayout(available: number, bottomInset: number): PadLayout {
  const paddingBottom = Math.max(bottomInset, MIN_BOTTOM);
  const full: PadLayout = { ...DESIGN, showTyped: true, paddingBottom };
  const smallest: PadLayout = { ...SMALLEST, showTyped: true, paddingBottom };
  const min = padHeight(smallest);
  if (available < min) return { ...smallest, showTyped: false };
  const t = Math.min(1, (available - min) / (padHeight(full) - min));
  const sizes = Object.fromEntries(
    (Object.keys(DESIGN) as (keyof PadSizes)[]).map((k) => [
      k,
      Math.floor(SMALLEST[k] + t * (DESIGN[k] - SMALLEST[k])),
    ]),
  ) as PadSizes;
  return { ...sizes, showTyped: true, paddingBottom };
}
