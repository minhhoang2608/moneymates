import * as Linking from "expo-linking";

import { fxSeedGroupOf, seedFxGroup, wantsFxGroup, wantsFxPay, wantsFxRate, wantsFxSummary } from "./fxSeed";

/** E2E launch parameter: `moneymates:///?e2e_perf_seed=1` starts the app on the performance data set (#580). */
export function wantsPerfSeed(url: string | null): boolean {
  return url != null && /[?&]e2e_perf_seed=1(&|#|$)/.test(url);
}

/** Seeds the app database when the launch URL asks for it. The last month is the current one, so Home has numbers. */
export async function seedPerfDataFromLaunchUrl(now: Date = new Date()): Promise<void> {
  const url = await Linking.getInitialURL();
  if (wantsFxGroup(url)) {
    const { db } = require("@/db/client") as typeof import("@/db/client");
    await seedFxGroup(
      db as unknown as import("@/db/seed").AnyDb,
      wantsFxRate(url),
      wantsFxSummary(url),
      wantsFxPay(url),
      fxSeedGroupOf(url),
    );
    return;
  }
  if (!wantsPerfSeed(url)) return;
  // Loaded here so that a normal launch never evaluates the seed.
  /* eslint-disable @typescript-eslint/no-require-imports */
  const { db } = require("@/db/client") as typeof import("@/db/client");
  const { buildPerfDataset } = require("@/db/perf/perfDataset") as typeof import("@/db/perf/perfDataset");
  const { seedPerfData } = require("@/db/perf/seedPerfData") as typeof import("@/db/perf/seedPerfData");
  const { monthKeyOf } = require("@/lib/stats/monthKey") as typeof import("@/lib/stats/monthKey");
  /* eslint-enable @typescript-eslint/no-require-imports */
  await seedPerfData(
    db as unknown as import("@/db/seed").AnyDb,
    buildPerfDataset({ endMonth: monthKeyOf(now.toISOString()) }),
  );
}
