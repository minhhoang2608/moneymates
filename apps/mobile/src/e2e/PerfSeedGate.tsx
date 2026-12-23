import { useEffect, useState, type ReactNode } from "react";

import { isE2E } from "./isE2E";
import { seedPerfDataFromLaunchUrl } from "./perfSeed";

/** E2E builds hold the first screen until the launch URL was checked for a seed request. Other builds: no-op. */
export function PerfSeedGate({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(!isE2E());
  const [error, setError] = useState<unknown>(null);
  useEffect(() => {
    if (ready) return;
    let alive = true;
    seedPerfDataFromLaunchUrl().then(
      () => alive && setReady(true),
      (e: unknown) => alive && setError(e ?? new Error("Perf seed failed")),
    );
    return () => {
      alive = false;
    };
  }, [ready]);
  // A failed seed must fail the flow, not run it on an empty database.
  if (error) throw error;
  return ready ? <>{children}</> : null;
}
