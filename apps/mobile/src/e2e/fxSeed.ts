import { createBankAccountRepository } from "@/db/repositories/bankAccountRepository";
import { createGroupExpenseRepository } from "@/db/repositories/groupExpenseRepository";
import { createGroupRepository } from "@/db/repositories/groupRepository";
import type { AnyDb } from "@/db/seed";

/** E2E launch parameter: `moneymates:///?e2e_fx_group=1` starts the app with a USD group (#874). */
export function wantsFxGroup(url: string | null): boolean {
  return url != null && /[?&]e2e_fx_group=(1|rate|summary|norate|pay|bangkok|tokyo)(&|#|$)/.test(url);
}

/** `e2e_fx_group=rate` also gives the group a rate of 1 USD = 26.000đ (#878). */
export function wantsFxRate(url: string | null): boolean {
  return url != null && /[?&]e2e_fx_group=(rate|summary|pay)(&|#|$)/.test(url);
}

/** `e2e_fx_group=summary` also adds expenses: Bình owes 35,50 USD and I owe An 10,00 USD (#880). `norate`: same, no rate (#881). */
export function wantsFxSummary(url: string | null): boolean {
  return url != null && /[?&]e2e_fx_group=(summary|norate|pay)(&|#|$)/.test(url);
}

/** `e2e_fx_group=pay` is `summary` plus a receiving bank account on the group, so the payback QR renders (#882). */
export function wantsFxPay(url: string | null): boolean {
  return url != null && /[?&]e2e_fx_group=pay(&|#|$)/.test(url);
}

/** `e2e_fx_group=bangkok` (USD) and `tokyo` (JPY) seed a differently named or denominated group (#902). Others: "New York" in USD. */
export function fxSeedGroupOf(url: string | null): { name: string; currency: string } {
  const m = url?.match(/[?&]e2e_fx_group=(bangkok|tokyo)(&|#|$)/);
  if (m?.[1] === "bangkok") return { name: "Bangkok", currency: "USD" };
  if (m?.[1] === "tokyo") return { name: "Tokyo", currency: "JPY" };
  return { name: "New York", currency: "USD" };
}

/** Creates the group (default USD "New York") with Tôi, An and Bình. */
export async function seedFxGroup(
  db: AnyDb,
  withRate = false,
  withExpenses = false,
  withAccount = false,
  named: { name: string; currency: string } = { name: "New York", currency: "USD" },
): Promise<void> {
  if (withAccount) {
    await createBankAccountRepository(db).addAccount({
      bank_bin: "970436",
      account_no: "0011001932418",
      account_name: "NGUYEN VAN TOI",
    });
  }
  const group = await createGroupRepository(db).createGroup({
    name: named.name,
    currency: named.currency,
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
