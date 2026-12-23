import fs from "node:fs";
import path from "node:path";

import { buildPerfDataset, PERF_END_MONTH } from "@/db/perf/perfDataset";
import { seedPerfData } from "@/db/perf/seedPerfData";
import type { AnyDb } from "@/db/seed";
import { openTestDb } from "@/db/testing/testDb";

/** `npm run perf:seed`: writes the performance data set to a fresh SQLite file. */
it("writes the performance data set", async () => {
  const file = path.join(__dirname, "out", "moneymates-perf.db");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.rmSync(file, { force: true });
  const endMonth = process.env.PERF_END_MONTH ?? PERF_END_MONTH;
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(endMonth)) throw new Error("PERF_END_MONTH must be YYYY-MM");
  const data = buildPerfDataset({ endMonth });
  const { sqlite, db } = openTestDb(file);
  await seedPerfData(db as unknown as AnyDb, data);
  sqlite.close();
  const counts = Object.entries(data).map(([table, rows]) => `${table}: ${rows.length}`);
  process.stdout.write(`\n${path.relative(process.cwd(), file)} (24 months up to ${endMonth})\n${counts.join(", ")}\n`);
});
