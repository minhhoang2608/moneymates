import { createGroupExpenseRepository } from "@/db/repositories/groupExpenseRepository";
import { createGroupRepository } from "@/db/repositories/groupRepository";
import type { AnyDb } from "@/db/seed";

/** E2E launch parameter: `moneymates:///?e2e_fx_group=1` starts the app with a USD group (#874). */
export function wantsFxGroup(url: string | null): boolean {
  return url != null && /[?&]e2e_fx_group=(1|rate|summary|norate)(&|#|$)/.test(url);
}

/** `e2e_fx_group=rate` also gives the group a rate of 1 USD = 26.000đ (#878). */
export function wantsFxRate(url: string | null): boolean {
  return url != null && /[?&]e2e_fx_group=(rate|summary)(&|#|$)/.test(url);
}

/** `e2e_fx_group=summary` also adds expenses: Bình owes 35,50 USD and I owe An 10,00 USD (#880). `norate`: same, no rate (#881). */
export function wantsFxSummary(url: string | null): boolean {
  return url != null && /[?&]e2e_fx_group=(summary|norate)(&|#|$)/.test(url);
}

/** Creates the USD group "New York" with Tôi, An and Bình. */
export async function seedFxGroup(db: AnyDb, withRate = false, withExpenses = false): Promise<void> {
  const group = await createGroupRepository(db).createGroup({
    name: "New York",
    currency: "USD",
    members: ["An", "Bình"],
    ...(withRate ? { exchange_rate: 260_000_000 } : {}),
  });
  if (!withExpenses) return;
  const [me, an, binh] = group.members;
  const expenses = createGroupExpenseRepository(db);
  const add = (payer: string, amount: number, others: string, note: string) =>
    expenses.createGroupExpense({
      groupId: group.id,
      amount,
      payerMemberId: payer,
      splitMode: "equal",
      shares: [{ memberId: payer }, { memberId: others }],
      occurredAt: new Date().toISOString(),
      note,
    });
  await add(me.id, 7100, binh.id, "Taxi");
  await add(an.id, 2000, me.id, "Cà phê");
}
