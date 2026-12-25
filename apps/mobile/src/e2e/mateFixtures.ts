import { ApiError } from "@/api/errors";
import type { MateAiRequest } from "@/api/mate";
import answers from "@/lib/mate/__fixtures__/answers.json";

import { registerE2eApiFixture } from "./apiAdapter";
import { isE2E } from "./isE2E";
import { currencyAnswer } from "./parseTextFixtures";

/** A sentence with this marker gets no answer until the user cancels or leaves (the "still thinking" state). */
export const E2E_SLOW_MARKER = "chậm quá";

/** E2E mode: the on-device rules run for real, and a sentence they can't read gets this fixed AI answer. */
export function registerE2eMateFixtures(): void {
  if (!isE2E()) return;
  registerE2eApiFixture("POST", "/ai/mate", (body: unknown, opts: { signal?: AbortSignal }) => {
    const sentence = (body as Partial<MateAiRequest> | null)?.sentence ?? "";
    const c = currencyAnswer(body);
    if (c) {
      const { expense } = answers.addExpenseNulls;
      return {
        intent: "add_expense",
        expense: {
          ...expense,
          amount: c.amount,
          // The real server sends both keys for a non-VND group; `currency` is the other code when there is one.
          currency: c.other_currency ?? (body as { currency: string }).currency,
          other_currency: c.other_currency,
        },
      };
    }
    if (!sentence.includes(E2E_SLOW_MARKER)) return answers.addExpenseNulls;
    return new Promise<never>((_, reject) => {
      const stop = () => reject(new ApiError("cancelled"));
      if (opts.signal?.aborted) stop();
      else opts.signal?.addEventListener("abort", stop);
    });
  });
}
