/** Heights of the listening view of the Voice tab at normal text size. */
const MATE_ROW = 30;
export const TRANSCRIPT_LINE = 30;
const STOP_BUTTON = 72;
const CAPTION = 36;
const GAPS = 4;
const HINTS_TOP = 6;
const HINT_LABEL = 17;
const HINT_GAP = 8;
const EXAMPLE = 43;
const HINTS_BOTTOM = 18;

export type VoiceListenLayout = {
  /** How many "Bạn có thể nói" examples are shown; with 0 the label is hidden too. */
  examples: 0 | 1 | 2;
  paddingTop: number;
  paddingBottom: number;
  gap: number;
  bars: number;
};

/** Height of the view with a transcript of `lines` lines. */
export function voiceListenHeight(l: VoiceListenLayout, fontScale = 1, lines = 1): number {
  const hints =
    l.examples === 0
      ? 0
      : HINTS_TOP + HINT_LABEL * fontScale + l.examples * (HINT_GAP + EXAMPLE * fontScale) + HINTS_BOTTOM;
  const text = (lines * TRANSCRIPT_LINE + CAPTION) * fontScale;
  return hints + l.paddingTop + MATE_ROW + text + l.bars + STOP_BUTTON + GAPS * l.gap + l.paddingBottom;
}

/**
 * The design (VoiceAdd.dc.html) when it fits. On a small phone the spacing shrinks and the examples go,
 * so the stop button and the caption are never cut off. Two transcript lines are planned for.
 */
export function voiceListenLayout(available: number, insetBottom: number, fontScale = 1): VoiceListenLayout {
  const full = { paddingTop: 22, paddingBottom: Math.max(insetBottom + 8, 26), gap: 14, bars: 48 };
  const tight = { paddingTop: 14, paddingBottom: Math.max(insetBottom + 8, 16), gap: 8, bars: 32 };
  const choices: VoiceListenLayout[] = [
    { examples: 2, ...full },
    { examples: 1, ...tight },
  ];
  return choices.find((c) => voiceListenHeight(c, fontScale, 2) <= available) ?? { examples: 0, ...tight };
}
