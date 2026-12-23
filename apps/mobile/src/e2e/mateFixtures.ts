import answers from "@/lib/mate/__fixtures__/answers.json";

import { registerE2eApiFixture } from "./apiAdapter";
import { isE2E } from "./isE2E";

/** E2E mode: the on-device rules run for real, and a sentence they can't read gets this fixed AI answer. */
export function registerE2eMateFixtures(): void {
  if (isE2E()) registerE2eApiFixture("POST", "/ai/mate", answers.addExpenseNulls);
}
