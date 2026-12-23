import { isE2E } from "./isE2E";

let forcedOffline = false;

/** Maestro/tests force the offline banner in E2E mode through `moneymates:///?e2e_offline=1`. */
export function setE2eOffline(v: boolean): void {
  forcedOffline = v;
}

export function e2eOfflineForced(): boolean {
  return isE2E() && forcedOffline;
}
