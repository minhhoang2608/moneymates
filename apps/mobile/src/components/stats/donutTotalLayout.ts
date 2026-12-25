// Size rule for the total in the middle of the Thống kê ring chart.
// The ring is drawn in a 42-unit viewBox with radius 15.9155 and stroke 6.
export const DONUT_SIZE = 132;
export const DONUT_TOTAL_DESIGN_SIZE = 15;
export const RING_GAP = 4;

const VIEWBOX = 42;
const RADIUS = 15.9155;
const STROKE = 6;

export function holeDiameter(size: number = DONUT_SIZE): number {
  return ((2 * (RADIUS - STROKE / 2)) / VIEWBOX) * size;
}

export function usableWidth(size: number = DONUT_SIZE): number {
  return holeDiameter(size) - 2 * RING_GAP;
}

/** Horizontal padding that makes the centre box as wide as the usable hole. */
export function donutCenterPadding(size: number = DONUT_SIZE): number {
  return (size - usableWidth(size)) / 2;
}

/** Upper-bound width of `text` in bold Inter at `fontSize` (advance factors rounded up). */
export function estimateTextWidth(text: string, fontSize: number): number {
  let em = 0;
  for (const ch of text) {
    if (ch >= "0" && ch <= "9") em += 0.6;
    else if (ch === "." || ch === ",") em += 0.28;
    else if (ch === "đ") em += 0.6;
    else em += 0.68;
  }
  return em * fontSize;
}

/** Design size when the total fits, otherwise the largest 0.5 step that fits after font scaling. */
export function donutTotalFontSize(text: string, fontScale: number = 1): number {
  const scale = fontScale > 0 ? fontScale : 1;
  const max = usableWidth();
  if (estimateTextWidth(text, DONUT_TOTAL_DESIGN_SIZE * scale) <= max) return DONUT_TOTAL_DESIGN_SIZE;
  let size = DONUT_TOTAL_DESIGN_SIZE;
  while (size > 1 && estimateTextWidth(text, size * scale) > max) size -= 0.5;
  return size;
}
