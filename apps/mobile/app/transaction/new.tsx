import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";

import { AddExpenseSheet } from "@/components/addExpense/AddExpenseSheet";
import { TransactionForm } from "@/components/transaction/TransactionForm";
import { useRepositories } from "@/db/RepositoriesProvider";
import { vi } from "@/i18n/vi";
import { billDateToLocal } from "@/lib/bill/billResult";
import { isLocalDate, localDateToDate } from "@/lib/stats/dayPopup";

type Params = {
  transactionId?: string;
  groupId?: string;
  amount?: string;
  note?: string;
  categoryId?: string;
  payerMemberId?: string;
  source?: string;
  aiError?: string;
  date?: string;
  attachmentUri?: string;
};

function receiptDate(iso: string | undefined): Date {
  const d = iso ? new Date(iso) : new Date();
  return Number.isNaN(d.getTime()) ? new Date() : d;
}

/** Edit: a group expense opens the shared sheet; a legacy personal row keeps the old form. */
function EditExpenseRoute({ transactionId, onClose }: { transactionId: string; onClose: () => void }) {
  const { transactions } = useRepositories();
  const [kind, setKind] = useState<"loading" | "group" | "legacy">("loading");
  useEffect(() => {
    let alive = true;
    transactions.getById(transactionId).then((row) => alive && setKind(row && row.group_id ? "group" : "legacy"));
    return () => {
      alive = false;
    };
  }, [transactions, transactionId]);
  if (kind === "loading") return null;
  if (kind === "group") return <AddExpenseSheet expenseId={transactionId} onClose={onClose} />;
  return <TransactionForm transactionId={transactionId} onClose={onClose} source="manual" />;
}

export default function NewTransactionScreen() {
  const router = useRouter();
  const p = useLocalSearchParams<Params>();
  const voice = p.source === "voice";
  const bill = p.source === "bill";
  const receipt = p.source === "receipt";
  const amount = /^\d+$/.test(p.amount ?? "") ? Number(p.amount) : null;
  const aiError = p.aiError && p.aiError in vi.apiErrors ? (p.aiError as keyof typeof vi.apiErrors) : null;
  const prefilled = voice || bill || receipt;
  const groupId = p.groupId;
  if (p.transactionId && !prefilled) {
    return <EditExpenseRoute transactionId={p.transactionId} onClose={() => router.back()} />;
  }
  if (!prefilled && !p.transactionId) {
    return (
      <AddExpenseSheet
        groupId={groupId}
        startAt={isLocalDate(p.date) ? localDateToDate(p.date) : undefined}
        onClose={() => router.back()}
        onVoice={(g) => router.replace({ pathname: "/voice", params: g ? { groupId: g } : {} })}
        onBill={(g) => router.replace({ pathname: "/bill", params: g ? { groupId: g } : {} })}
      />
    );
  }
  return (
    <TransactionForm
      transactionId={p.transactionId}
      groupId={p.groupId}
      onClose={() => router.back()}
      source={voice ? "voice" : bill ? "bill" : receipt ? "receipt" : "manual"}
      initial={
        voice || bill || receipt
          ? {
              amountVnd: amount,
              note: p.note ?? "",
              categoryId: p.categoryId || null,
              payerMemberId: p.payerMemberId || null,
              ...(bill ? { occurredAt: billDateToLocal(p.date, new Date()), photoUri: p.attachmentUri || null } : {}),
              ...(receipt ? { occurredAt: receiptDate(p.date), photoUri: p.attachmentUri || null } : {}),
            }
          : undefined
      }
      onVoice={
        groupId && !prefilled && !p.transactionId
          ? () => router.replace({ pathname: "/voice", params: { groupId } })
          : undefined
      }
      onBill={
        groupId && !prefilled && !p.transactionId
          ? () => router.replace({ pathname: "/bill", params: { groupId } })
          : undefined
      }
      notice={voice && aiError ? vi.apiErrors[aiError] : undefined}
    />
  );
}
