import { createGroupRepository } from "@/db/repositories/groupRepository";
import type { AnyDb } from "@/db/seed";

/** E2E launch parameter: `moneymates:///?e2e_fx_group=1` starts the app with a USD group (#874). */
export function wantsFxGroup(url: string | null): boolean {
  return url != null && /[?&]e2e_fx_group=(1|rate)(&|#|$)/.test(url);
}

/** `e2e_fx_group=rate` also gives the group a rate of 1 USD = 26.000đ (#878). */
export function wantsFxRate(url: string | null): boolean {
  return url != null && /[?&]e2e_fx_group=rate(&|#|$)/.test(url);
}

/** Creates the USD group "New York" with Tôi, An and Bình. */
export async function seedFxGroup(db: AnyDb, withRate = false): Promise<void> {
  await createGroupRepository(db).createGroup({
    name: "New York",
    currency: "USD",
    members: ["An", "Bình"],
    ...(withRate ? { exchange_rate: 260_000_000 } : {}),
  });
}
