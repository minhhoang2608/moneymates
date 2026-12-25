import * as repositories from "@/db/repositories";
import { openTestDb } from "@/db/testing/testDb";

import { isReadMethod, trackWrites } from "../trackWrites";

/**
 * Every method of the real repositories that does not bump the data version. Each one was checked to only read.
 * A new method whose name starts like a read (get, list, is, check, export, validate...) but writes would leave Home
 * stale, so adding one here is a deliberate review step: this test fails until it is listed.
 */
const EXPECTED_READS = [
  "AppSetting.get",
  "Backup.exportSnapshot",
  "Backup.getLastBackupAt",
  "BankAccount.getDefaultAccount",
  "BankAccount.listAccounts",
  "Category.listByKind",
  "CustomCurrency.assertEditable",
  "CustomCurrency.list",
  "CustomCurrency.listRows",
  "Group.countGroups",
  "Group.getGroup",
  "Group.listGroups",
  "GroupExpense.getBill",
  "GroupExpense.getDayTotals",
  "GroupExpense.getExpensesForDay",
  "GroupExpense.getMonthDetail",
  "GroupExpense.getMonthSummary",
  "GroupExpense.getShares",
  "GroupExpense.getYearMonthTotals",
  "GroupExpense.groupTotal",
  "GroupExpense.listGroupExpenses",
  "GroupExpense.listRecapExpenses",
  "GroupExpense.listSpentInGroup",
  "GroupExpense.myCategoryTotalsInMonth",
  "GroupExpense.myMonthTotalsInRange",
  "GroupExpense.myShareByMonth",
  "GroupExpense.mySharesInMonth",
  "GroupExpense.mySharesInRange",
  "GroupExpense.myUnconvertedInMonth",
  "GroupExpense.myUnconvertedInRange",
  "GroupExpense.spentInGroup",
  "GroupExpense.spentInGroupBy",
  "HandOff.get",
  "HandOff.listPendingQrImages",
  "HandOff.listReceiptCandidates",
  "HandOffMemory.getDefaultSuggestionDismissed",
  "HandOffMemory.getLastUsedByBank",
  "HandOffMemory.getShareMemory",
  "MoneySource.listSources",
  "PaymentAppPrefs.getAppOrder",
  "PaymentAppPrefs.getEnabledApps",
  "PaymentAppPrefs.hasChosen",
  "Preferences.getAlertOverLastMonth",
  "Preferences.getAppLockEnabled",
  "Preferences.getDefaultCurrency",
  "Preferences.getNonAutofillMode",
  "Preferences.getQrAutoDelete",
  "Preferences.getThemePreference",
  "Profile.getOnboardingCompletedAt",
  "Profile.getProfile",
  "Settlement.getGroupState",
  "Settlement.getGroupSummary",
  "Settlement.getVndSettlement",
  "Settlement.latestPayments",
  "Settlement.listMemberExpenses",
  "Settlement.listOpenBalances",
  "Settlement.listPayments",
  "Settlement.totalReceivable",
  "Settlement.unconvertedBalances",
  "Transaction.getById",
  "Transaction.lastRecordedAtByGroup",
  "Transaction.lastUsedTarget",
  "Transaction.list",
  "Transaction.listHistoryPage",
  "Transaction.listWithReceiptFlag",
];

describe("trackWrites (#1056)", () => {
  it("classifies reads and treats every other method as a write", () => {
    for (const read of [
      "getProfile",
      "listGroups",
      "countGroups",
      "totalReceivable",
      "myShareByMonth",
      "latestPayments",
    ]) {
      expect(isReadMethod(read)).toBe(true);
    }
    for (const write of [
      "createGroupExpense",
      "markPaid",
      "undoPayment",
      "setDisplayName",
      "attachReceipt",
      "restoreSnapshot",
    ]) {
      expect(isReadMethod(write)).toBe(false);
    }
  });

  it("calls onWrite after a write resolves, not after a read or a failed write", async () => {
    const onWrite = jest.fn();
    const repo = trackWrites(
      {
        listThings: async () => [1],
        createThing: async () => "id",
        deleteThing: async () => {
          throw new Error("boom");
        },
        syncWrite: () => 1,
      },
      onWrite,
    );
    await repo.listThings();
    expect(onWrite).not.toHaveBeenCalled();
    await repo.createThing();
    expect(onWrite).toHaveBeenCalledTimes(1);
    await expect(repo.deleteThing()).rejects.toThrow("boom");
    expect(onWrite).toHaveBeenCalledTimes(1);
    repo.syncWrite();
    expect(onWrite).toHaveBeenCalledTimes(2);
  });

  it("over the real repositories, exactly the reviewed methods count as reads", () => {
    const db = openTestDb().db as never;
    const reads: string[] = [];
    const writes: string[] = [];
    for (const [key, factory] of Object.entries(repositories)) {
      const match = /^create(.+)Repository$/.exec(key);
      if (!match || typeof factory !== "function") continue;
      const repo = (factory as (d: never) => Record<string, unknown>)(db);
      for (const [name, value] of Object.entries(repo)) {
        if (typeof value !== "function") continue;
        (isReadMethod(name) ? reads : writes).push(`${match[1]}.${name}`);
      }
    }
    expect(reads.sort()).toEqual(EXPECTED_READS);
    // The set is not trivially all reads: the writes are a real, non-empty part of it.
    expect(writes.length).toBeGreaterThan(30);
    for (const known of [
      "Group.createGroup",
      "Settlement.markPaid",
      "Backup.restoreSnapshot",
      "Profile.setDisplayName",
    ]) {
      expect(writes).toContain(known);
    }
  });
});
