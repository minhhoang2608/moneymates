import { formatTiming, measure } from "../measure";
import { createPrng } from "../prng";
import { PERF_TARGET_MS } from "../targets";

it("the thresholds match the plan § 9", () => {
  expect(PERF_TARGET_MS).toEqual({
    coldStart: 2000,
    tapResponse: 100,
    monthChange: 150,
    saveExpense: 200,
    history: 300,
    mateRules: 300,
  });
});

describe("createPrng", () => {
  it("repeats the sequence for a seed and stays in range", () => {
    const [a, b, c] = [createPrng(1), createPrng(1), createPrng(2)];
    const take = (p: ReturnType<typeof createPrng>) => Array.from({ length: 200 }, () => p.int(3, 7));
    const first = take(a);
    expect(take(b)).toEqual(first);
    expect(take(c)).not.toEqual(first);
    expect(new Set(first)).toEqual(new Set([3, 4, 5, 6, 7]));
  });
});

describe("measure", () => {
  it("reports the median and the maximum without the warm-up call", async () => {
    const durations = [500, 5, 1, 90, 2, 3]; // the first one is the warm-up
    let now = 0;
    const clock = jest.spyOn(performance, "now").mockImplementation(() => now);
    const timing = await measure("Query", async () => {
      now += durations.shift()!;
    });
    clock.mockRestore();
    expect(timing).toEqual({ name: "Query", medianMs: 3, maxMs: 90, runs: 5 });
    expect(formatTiming(timing, 300)).toBe("Query: 3.0 ms (max 90.0, budget 300)");
  });
});
