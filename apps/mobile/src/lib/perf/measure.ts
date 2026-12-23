export type Timing = { name: string; medianMs: number; maxMs: number; runs: number };

/**
 * Times an async function: one warm-up call (module loading, statement preparation), then `runs` measured calls.
 * Callers compare the median, so one garbage-collection pause does not fail a check.
 */
export async function measure(name: string, fn: () => Promise<unknown> | unknown, runs = 5): Promise<Timing> {
  await fn();
  const times: number[] = [];
  for (let i = 0; i < runs; i++) {
    const t0 = performance.now();
    await fn();
    times.push(performance.now() - t0);
  }
  times.sort((a, b) => a - b);
  return { name, medianMs: times[Math.floor(runs / 2)], maxMs: times[runs - 1], runs };
}

/** One line per timing: `Home totals: 12.3 ms (max 15.0, budget 2000)`. */
export function formatTiming(t: Timing, budgetMs: number): string {
  return `${t.name}: ${t.medianMs.toFixed(1)} ms (max ${t.maxMs.toFixed(1)}, budget ${budgetMs})`;
}
