export const MAX_DURATION = 250;
export const durations = { press: 120, fast: 150, base: 200, slow: 250 } as const;
export const pressScale = 0.97;
export const pressOpacity = 0.85;
/** Pause between the short bob/blink bursts of the Mate robot. */
export const MATE_IDLE_MS = 5000;
/** Lift of the row being dragged (reorder lists). */
export const dragLift = 1.03;
export const dragShadow = { offsetY: 4, opacity: 0.15, radius: 8, elevation: 6 } as const;
