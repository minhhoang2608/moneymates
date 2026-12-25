import { useCallback, useMemo, useRef, useState } from "react";

import { ConfirmPopup } from "@/components/ConfirmPopup";
import { useRepositories } from "@/db/RepositoriesProvider";
import { vi } from "@/i18n/vi";
import { deleteCaption } from "@/lib/group/expenseLine";
import { currencyOf } from "@/lib/currency";
import { formatMoney } from "@/lib/money";
import { describeDeleteImpact, impactMessage } from "@/lib/settlement";
import { useExpenseChanges } from "@/stores/expenseChanges";
import { useToast } from "@/stores/toast";

/** What the popup needs to know about the expense being deleted. */
export type DeletableExpense = {
  id: string;
  group_id: string | null;
  title: string;
  amount: number;
  currency?: string;
};

type Pending = {
  row: DeletableExpense;
  caption?: string;
  warnings: string[];
  currency: ReturnType<typeof currencyOf>;
};

/**
 * Shared delete flow of the three expense screens: popup (with the paid-balance consequence) -> optimistic
 * removal -> toast with "Hoàn tác". Settlement payments are never touched.
 */
export function useExpenseDelete({
  onDeleted,
  onRestored,
}: {
  /** Called right after the DB soft delete, to remove the row from the screen at once. */
  onDeleted?: (row: DeletableExpense) => void;
  /** Called after Hoàn tác restored the row, to reload the screen. */
  onRestored?: (row: DeletableExpense) => void;
}) {
  const { transactions, groups, groupExpenses, settlements } = useRepositories();
  const [pending, setPending] = useState<Pending | null>(null);
  const deletedRow = useRef<DeletableExpense | null>(null);

  const request = useCallback(
    async (row: DeletableExpense) => {
      let warnings: string[] = [];
      let caption: string | undefined;
      let currency = currencyOf(row.currency);
      if (row.group_id) {
        try {
          const [group, saved] = await Promise.all([groups.getGroup(row.group_id), transactions.getById(row.id)]);
          const payer = group.members.find((m) => m.id === saved?.paid_by_member_id);
          caption = deleteCaption(group.name, payer);
          currency = currencyOf(group.currency);
        } catch {
          caption = undefined; // group not found: delete without a caption
        }
        try {
          const state = await settlements.getGroupState(row.group_id);
          const names = new Map(state.members.map((m) => [m.id, m.name]));
          const { warnings: w } = describeDeleteImpact(row.id, state);
          warnings = w.map((i) => impactMessage(names.get(i.memberId) ?? "", i, "delete"));
        } catch {
          warnings = []; // group or expense not found: delete without a consequence note
        }
      }
      setPending({ row, caption, warnings, currency });
    },
    [groups, transactions, settlements],
  );

  const cancel = useCallback(() => setPending(null), []);

  const confirm = useCallback(async () => {
    if (!pending) return;
    const { row } = pending;
    if (row.group_id) await groupExpenses.softDeleteExpense(row.id);
    else await transactions.softDelete(row.id);
    deletedRow.current = row;
    setPending(null);
    useExpenseChanges.getState().bump();
    useToast.getState().show(vi.expenseDelete.deleted, {
      label: vi.expenseDelete.undo,
      onPress: () => {
        void (async () => {
          if (row.group_id) await groupExpenses.restoreExpense(row.id);
          else await transactions.restore(row.id);
          onRestored?.(row);
          useExpenseChanges.getState().bump();
        })();
      },
    });
  }, [pending, groupExpenses, transactions, onRestored]);

  // Navigation in onDeleted waits until the popup's Modal is gone (same-tick close crashes Fabric).
  const hidden = useCallback(() => {
    const row = deletedRow.current;
    deletedRow.current = null;
    if (row) onDeleted?.(row);
  }, [onDeleted]);

  const popup = useMemo(
    () => (
      <ConfirmPopup
        visible={pending !== null}
        testID="expense-delete-popup"
        title={vi.expenseDelete.title}
        itemName={pending?.row.title ?? ""}
        itemCaption={pending?.caption}
        amount={pending ? formatMoney(pending.row.amount, pending.currency) : undefined}
        warning={pending?.warnings}
        message={vi.expenseDelete.recalc}
        confirmLabel={vi.expenseDelete.delete}
        onConfirm={confirm}
        onCancel={cancel}
        onHidden={hidden}
      />
    ),
    [pending, confirm, cancel, hidden],
  );

  return { request, popup };
}
