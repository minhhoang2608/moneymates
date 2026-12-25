import { useCallback, useMemo, useRef, useState } from "react";

import { ConfirmPopup } from "@/components/ConfirmPopup";
import { useRepositories } from "@/db/RepositoriesProvider";
import { vi } from "@/i18n/vi";
import { deleteCaption } from "@/lib/group/expenseLine";
import { currencyOf } from "@/lib/currency";
import { formatMoney } from "@/lib/money";
import { describeEditImpact, impactMessage, type GroupExpense } from "@/lib/settlement";

type EditRequest = {
  id: string;
  groupId: string;
  title: string;
  /** The expense as it will be saved. */
  edited: GroupExpense;
  save: () => Promise<void>;
};

type Pending = EditRequest & { caption?: string; warnings: string[]; currency: ReturnType<typeof currencyOf> };

/**
 * Runs `save` at once, or first asks when the edit changes the balance of somebody who already paid.
 * Settlement payments are never touched.
 */
export function useExpenseEditCheck() {
  const { groups, settlements } = useRepositories();
  const [pending, setPending] = useState<Pending | null>(null);
  // A second tap on "Lưu lại" while the balances load must not save twice.
  const running = useRef(false);

  const check = useCallback(
    async (request: EditRequest) => {
      if (running.current) return;
      running.current = true;
      let warnings: string[] = [];
      let caption: string | undefined;
      let currency = currencyOf("VND");
      try {
        const state = await settlements.getGroupState(request.groupId);
        const names = new Map(state.members.map((m) => [m.id, m.name]));
        warnings = describeEditImpact(request.id, request.edited, state).warnings.map((i) =>
          impactMessage(names.get(i.memberId) ?? "", i, "edit"),
        );
        if (warnings.length > 0) {
          const group = await groups.getGroup(request.groupId);
          currency = currencyOf(group.currency);
          caption = deleteCaption(
            group.name,
            group.members.find((m) => m.id === request.edited.paidBy),
          );
        }
      } catch {
        // Group or expense not found: the save itself reports the problem.
      }
      try {
        if (warnings.length === 0) await request.save();
        else setPending({ ...request, caption, warnings, currency });
      } finally {
        running.current = false;
      }
    },
    [groups, settlements],
  );

  const cancel = useCallback(() => setPending(null), []);

  const confirm = useCallback(async () => {
    if (!pending) return;
    await pending.save();
    setPending(null);
  }, [pending]);

  const popup = useMemo(
    () => (
      <ConfirmPopup
        visible={pending !== null}
        testID="expense-edit-popup"
        tone="primary"
        title={vi.expenseEdit.confirmTitle}
        itemName={pending?.title ?? ""}
        itemCaption={pending?.caption}
        amount={pending ? formatMoney(pending.edited.amount, pending.currency) : undefined}
        warning={pending?.warnings}
        message={vi.expenseDelete.recalc}
        confirmLabel={vi.addExpense.saveEdit}
        onConfirm={confirm}
        onCancel={cancel}
      />
    ),
    [pending, confirm, cancel],
  );

  return { check, popup };
}
