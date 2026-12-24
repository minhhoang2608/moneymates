import type { Repositories } from "../../db/RepositoriesProvider";
import { currencyOf } from "../currency";
import { vi } from "../../i18n/vi";
import type { MateCard } from "./chat";
import { toLocalDate } from "./dayWords";

export type MateCardRepos = Pick<Repositories, "transactions" | "groups" | "groupExpenses" | "categories"> &
  Partial<Pick<Repositories, "customCurrencies">>;

/** Reads a saved group expense for its card. Null when it was deleted or is not a group expense. */
export async function loadMateCard(repos: MateCardRepos, txnId: string): Promise<MateCard | null> {
  const row = await repos.transactions.getById(txnId);
  if (!row?.group_id) return null;
  const [group, shares, categories] = await Promise.all([
    repos.groups.getGroup(row.group_id),
    repos.groupExpenses.getShares(txnId),
    repos.categories.listByKind("expense"),
  ]);
  const own = group.currency !== "VND" ? ((await repos.customCurrencies?.list()) ?? []) : [];
  const categoryName = categories.find((c) => c.id === row.category_id)?.name ?? "";
  const payer = group.members.find((m) => m.id === row.paid_by_member_id);
  return {
    txnId,
    name: row.note || categoryName,
    amount: row.amount,
    ...(group.currency !== "VND" ? { currency: currencyOf(group.currency, own) } : {}),
    payerName: payer ? (payer.isMe ? vi.groups.me : payer.displayName) : "",
    splitMode: row.split_mode ?? "equal",
    shareCount: shares.length,
    categoryName,
    groupName: group.name,
    date: toLocalDate(new Date(row.occurred_at)),
  };
}
