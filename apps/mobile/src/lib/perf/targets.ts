/** v1.1 performance targets in milliseconds, from docs/plan-chuc-nang-giao-dien.md § 9 "Hiệu năng". */
export const PERF_TARGET_MS = {
  /** Cold start until Home shows its numbers. */
  coldStart: 2000,
  /** Switching tabs, opening the day popup, the add sheet or Mate. */
  tapResponse: 100,
  /** Changing the month on the Home calendar. */
  monthChange: 150,
  /** Saving, editing or deleting an expense (no AI). */
  saveExpense: 200,
  /** Opening Lịch sử, changing a filter or searching. */
  history: 300,
  /** Mate understanding a simple sentence with the on-device rules. */
  mateRules: 300,
} as const;

/** The data set the targets are measured on (same section of the plan). */
export const PERF_DATA_SIZE = { expenses: 5000, groups: 30, membersPerGroup: 10, months: 24 } as const;
