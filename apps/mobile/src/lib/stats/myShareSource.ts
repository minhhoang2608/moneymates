import type { MyShare } from "./monthTotals";

/** Loads my share of group expenses for a "YYYY-MM" month. In v1.1 this is the only source of expense totals. */
export type MyShareSource = (month: string) => Promise<MyShare[]>;

export const emptyMyShareSource: MyShareSource = async () => [];
