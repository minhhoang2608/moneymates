/** Returns a copy of `list` with the item at `from` moved to `to` (indices are clamped). */
export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  const next = [...list];
  if (from < 0 || from >= next.length) return next;
  const target = Math.max(0, Math.min(next.length - 1, to));
  if (target === from) return next;
  const [item] = next.splice(from, 1);
  next.splice(target, 0, item);
  return next;
}

/** Index a row ends on after being dragged `dy` pixels, clamped to the list. */
export function targetIndex(from: number, dy: number, rowHeight: number, length: number): number {
  "worklet";
  return Math.max(0, Math.min(length - 1, from + Math.round(dy / rowHeight)));
}

/** Drag offset limited so the row stays inside the list card. */
export function clampDrag(from: number, dy: number, rowHeight: number, length: number): number {
  "worklet";
  return Math.max(-from * rowHeight, Math.min((length - 1 - from) * rowHeight, dy)) + 0;
}

/** Vertical shift of the row at `index` while the row `from` is dragged to `to`: the gap opens where it will land. */
export function rowShift(index: number, from: number, to: number, rowHeight: number): number {
  "worklet";
  if (from < 0 || index === from) return 0;
  if (to > from && index > from && index <= to) return -rowHeight;
  if (to < from && index < from && index >= to) return rowHeight;
  return 0;
}
