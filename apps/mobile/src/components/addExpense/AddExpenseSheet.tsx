import { useEffect, useMemo, useRef, useState } from "react";
import { BackHandler, Keyboard, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";

import { useFooterPadding } from "@/lib/useKeyboardInset";
import { KeyboardInsetView } from "@/components/keyboard/KeyboardInsetView";
import { GradientButton, GradientFill } from "@/components/GradientButton";
import { CloseIcon } from "@/components/icons";
import { PressableScale } from "@/components/PressableScale";
import { GroupCardPicker } from "@/components/target/GroupCardPicker";
import { useTargetDefault } from "@/components/target/useTargetDefault";
import { DateTimeField } from "@/components/transaction/DateTimeField";
import { useExpenseDelete } from "@/components/expense/useExpenseDelete";
import { useExpenseEditCheck } from "@/components/expense/useExpenseEditCheck";
import { useRepositories } from "@/db/RepositoriesProvider";
import type { CategoryRow, ExpenseBillInput, GroupExpensePatch, GroupMember, TransactionRow } from "@/db/repositories";
import { vi } from "@/i18n/vi";
import { itemsFromStored, NO_ITEMS, splitFromItems, type ItemForm } from "@/lib/bill/itemSplit";
import { suggestCategory } from "@/lib/category";
import { EQUAL_SPLIT, splitFromStored, splitProblem, viewSplit } from "@/lib/group/splitForm";
import { currencyOf, VND, type Currency } from "@/lib/currency";
import { interpretPadInputIn, minorToInputText } from "@/lib/money";
import { durations, useReduceMotion } from "@/lib/motion";
import { haptics } from "@/lib/haptics";
import { persistAttachment } from "@/lib/photoPicker";
import { isGroupEnded, systemClock, type Clock, type Target } from "@/lib/target";
import { buildGroupExpenseInput, validateForm } from "@/lib/transaction/form";
import { useDiscardGuard } from "@/hooks/useDiscardGuard";
import {
  draftChanged,
  draftSnapshot,
  useAddExpenseDraft,
  type AddExpenseMode,
  type DraftSnapshot,
} from "@/stores/addExpenseDraft";
import { useExpenseChanges } from "@/stores/expenseChanges";
import { useToast } from "@/stores/toast";
import { fontFamily, fontSize, radii } from "@/theme";
import type { Theme } from "@/theme/ThemeProvider";
import { useTheme } from "@/theme/ThemeProvider";
import { headerButton, sheetScrim } from "@/theme/tokens";
import { useThemedStyles } from "@/theme/useThemedStyles";

import { AmountPad } from "./AmountPad";
import { BillItemsSheet, type ItemSplitResult } from "./BillItemsSheet";
import { BillPane } from "./BillPane";
import { BillPhotoCard } from "./BillPhotoCard";
import { ManualPane } from "./ManualPane";
import { ModeSwitcher } from "./ModeSwitcher";
import { SplitSheet } from "./SplitSheet";
import { VoicePane } from "./VoicePane";

const OFFSCREEN = 700;
const SHEET_SHARE = 0.92;
/** Header with the group card and the tabs, until its real height is measured. */
const HEADER_HEIGHT = 196;
const NO_MEMBERS: GroupMember[] = [];

/** Copies the bill photo out of the cache; a failed copy must not lose the expense. */
function keepPhoto(uri: string): string | null {
  try {
    return persistAttachment(uri);
  } catch {
    return null;
  }
}

type Props = {
  /** Edit mode: opens this group expense prefilled (no mode switcher, Xoá + Lưu lại footer). */
  expenseId?: string;
  groupId?: string;
  /** Where "Thời gian" starts, for example the day picked on the Home calendar; the current time by default. */
  startAt?: Date;
  /** Fills the name of a new expense, for example the sentence Mate could not read. */
  initialName?: string;
  /** The mode the sheet opens in (add only); Nhập tay by default. */
  initialMode?: AddExpenseMode;
  onClose: () => void;
  clock?: Clock;
};

/** "Thêm chi tiêu" / "Sửa khoản chi" bottom sheet: group card, mode switcher (add only) and the Nhập tay form. */
export function AddExpenseSheet({
  expenseId,
  groupId,
  startAt,
  initialName = "",
  initialMode,
  onClose: closeSheet,
  clock,
}: Props) {
  // Fresh draft every time the sheet opens: reset synchronously, before the first render reads the store.
  useState(() => {
    useAddExpenseDraft.getState().reset();
    useAddExpenseDraft.getState().setField("name", initialName);
    if (initialMode && !expenseId) useAddExpenseDraft.getState().setMode(initialMode);
  });
  // What the form looked like when it opened (or was loaded or cleared): leaving asks only when it differs.
  const [baseline, setBaseline] = useState<DraftSnapshot>(() => draftSnapshot(useAddExpenseDraft.getState()));
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const footerPadding = useFooterPadding(12);
  const reduceMotion = useReduceMotion();
  const { categories, groups, groupExpenses, transactions } = useRepositories();
  const isEdit = !!expenseId;
  // Edit mode is locked to the expense's group (the repository can't move an expense between groups).
  const [edit, setEdit] = useState<{
    row: TransactionRow;
    target: Extract<Target, { kind: "group" }>;
    /** The stored item list, to tell whether the form still uses it. */
    itemBill: ExpenseBillInput | null;
  } | null>(null);
  const [editMissing, setEditMissing] = useState(false);
  const targetState = useTargetDefault({ fromGroupId: groupId, clock });
  const target: Target = edit?.target ?? targetState.target;
  const targetGroupId = target.kind === "group" ? target.groupId : undefined;

  const mode = useAddExpenseDraft((s) => s.mode);
  const amountText = useAddExpenseDraft((s) => s.amountText);
  const amountVnd = useAddExpenseDraft((s) => s.amountVnd);
  const name = useAddExpenseDraft((s) => s.name);
  const categoryId = useAddExpenseDraft((s) => s.categoryId);
  const categoryTouched = useAddExpenseDraft((s) => s.categoryTouched);
  const payerMemberId = useAddExpenseDraft((s) => s.payerMemberId);
  const occurredAtDraft = useAddExpenseDraft((s) => s.occurredAt);
  const split = useAddExpenseDraft((s) => s.split);
  const photoUri = useAddExpenseDraft((s) => s.photoUri);
  const toCheck = useAddExpenseDraft((s) => s.toCheck);
  const billNotice = useAddExpenseDraft((s) => s.billNotice);
  const billQuestion = useAddExpenseDraft((s) => s.billQuestion);
  const items = useAddExpenseDraft((s) => s.items);
  const itemBill = useAddExpenseDraft((s) => s.itemBill);
  const setField = useAddExpenseDraft((s) => s.setField);

  const [list, setList] = useState<CategoryRow[]>([]);
  const [loaded, setLoaded] = useState<{
    groupId: string;
    members: GroupMember[];
    currency: Currency;
    rate: number | null;
  } | null>(null);
  // Members of the current target only: a stale list from a previously picked group is ignored.
  const members = loaded && loaded.groupId === targetGroupId ? loaded.members : NO_MEMBERS;
  // The group currency; `amountVnd` and every amount below are minor units of it (VND: đồng).
  const currency = loaded && loaded.groupId === targetGroupId ? loaded.currency : VND;
  const rateX10000 = loaded && loaded.groupId === targetGroupId ? loaded.rate : null;
  const [padOpen, setPadOpen] = useState(false);
  const windowHeight = useWindowDimensions().height;
  const [rootHeight, setRootHeight] = useState<number | null>(null);
  const [headerHeight, setHeaderHeight] = useState(HEADER_HEIGHT);
  const padShown = mode === "manual" && padOpen;
  const closePad = () => {
    // Drops the focus, so the next tap on the amount opens the pad again.
    Keyboard.dismiss();
    setPadOpen(false);
  };
  const closePadRef = useRef(closePad);
  useEffect(() => {
    closePadRef.current = closePad;
  });
  // The pad is an inline layer, not a Modal: Android Back closes only the pad and keeps the amount (#1054).
  useEffect(() => {
    if (!padShown) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      closePadRef.current();
      return true;
    });
    return () => sub.remove();
  }, [padShown]);
  const paneHeight = Math.floor((rootHeight ?? windowHeight) * SHEET_SHARE - headerHeight);
  const [splitOpen, setSplitOpen] = useState(false);
  const [itemsOpen, setItemsOpen] = useState(false);
  // The items as they were when the sheet opened: closing without using them undoes the edits of a split in use.
  const itemsBefore = useRef<ItemForm | null>(null);
  const [timeOpen, setTimeOpen] = useState(false);
  const [error, setError] = useState<"amount" | "category" | "save" | null>(null);
  const [startTime] = useState(() => startAt ?? new Date());
  const occurredAt = occurredAtDraft ?? startTime;
  const voiceText = useAddExpenseDraft((s) => s.voiceText);
  const dirty = draftChanged(
    baseline,
    draftSnapshot({
      amountText,
      name,
      categoryTouched,
      categoryId,
      payerMemberId,
      occurredAt: occurredAtDraft,
      split,
      photoUri,
      itemBill,
      voiceText,
    }),
  );
  const guard = useDiscardGuard(dirty);
  // Saving, deleting or sending are intentional: they leave without asking.
  const onClose = () => {
    guard.release();
    closeSheet();
  };

  useEffect(() => {
    if (!expenseId) return;
    let alive = true;
    (async () => {
      const row = await transactions.getById(expenseId);
      if (!row?.group_id) throw new Error("not a group expense");
      const [group, shares, bill] = await Promise.all([
        groups.getGroup(row.group_id),
        groupExpenses.getShares(expenseId),
        groupExpenses.getBill(expenseId),
      ]);
      if (!alive) return;
      useAddExpenseDraft.getState().loadForEdit({
        amountText: minorToInputText(row.amount, currencyOf(group.currency).minorDigits),
        amountVnd: row.amount,
        name: row.note,
        categoryId: row.category_id,
        categoryTouched: true,
        payerMemberId: row.paid_by_member_id,
        occurredAt: new Date(row.occurred_at),
        split: splitFromStored(
          row.split_mode ?? "equal",
          shares.map((x) => ({ memberId: x.member_id, amount: x.amount, value: x.value })),
          group.members.map((m) => m.id),
          currencyOf(group.currency),
        ),
        items: bill && itemsFromStored(bill),
        itemBill: bill,
      });
      setBaseline(draftSnapshot(useAddExpenseDraft.getState()));
      const ended = isGroupEnded(group, (clock ?? systemClock)());
      setEdit({
        row,
        target: { kind: "group", groupId: group.id, name: group.name, icon: group.icon, ended },
        itemBill: bill,
      });
    })().catch(() => alive && setEditMissing(true));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expenseId, transactions, groups, groupExpenses]);

  // Deleted meanwhile: nothing to edit.
  useEffect(() => {
    if (editMissing) onClose();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editMissing]);

  useEffect(() => {
    let alive = true;
    categories.listByKind("expense").then((rows) => alive && setList(rows));
    return () => {
      alive = false;
    };
  }, [categories]);

  useEffect(() => {
    if (!targetGroupId) return;
    let alive = true;
    groups.getGroup(targetGroupId).then(
      (g) =>
        alive &&
        setLoaded({
          groupId: targetGroupId,
          members: g.members,
          currency: currencyOf(g.currency),
          rate: g.exchange_rate ?? null,
        }),
    );
    return () => {
      alive = false;
    };
  }, [groups, targetGroupId]);

  // Auto-pick the category from the name until the user taps a chip.
  const suggestedId = useMemo(() => {
    const hit = suggestCategory(null, name);
    return hit ? (list.find((c) => c.name === hit.name)?.id ?? null) : null;
  }, [name, list]);
  const fallbackId = useMemo(() => list.find((c) => c.name === "Khác")?.id ?? null, [list]);
  const effectiveCategoryId = categoryTouched ? (categoryId ?? fallbackId) : (suggestedId ?? categoryId ?? fallbackId);

  const payerId =
    members.find((m) => m.id === payerMemberId)?.id ?? (members.find((m) => m.isMe) ?? members[0])?.id ?? null;
  const splitView = viewSplit(
    split,
    members.map((m) => m.id),
    amountVnd,
    currency,
  );
  const { draft } = splitView;
  const expenseTitle = name.trim() || list.find((c) => c.id === effectiveCategoryId)?.name || vi.addExpense.editTitle;
  const canSave = !!targetGroupId && !!payerId && draft.ok;

  const { request: requestDelete, popup: deletePopup } = useExpenseDelete({ onDeleted: () => onClose() });
  const { check: checkEdit, popup: editPopup } = useExpenseEditCheck();

  const setAmountText = (t: string) => {
    setField("amountText", t);
    setField("amountVnd", interpretPadInputIn(t, currency).vnd);
    if (error === "amount") setError(null);
  };

  const progress = useSharedValue(reduceMotion ? 1 : 0);
  useEffect(() => {
    progress.value = reduceMotion ? 1 : withTiming(1, { duration: durations.slow });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduceMotion]);
  const sheetStyle = useAnimatedStyle(() => ({ transform: [{ translateY: (1 - progress.value) * OFFSCREEN }] }));
  const backdropStyle = useAnimatedStyle(() => ({ opacity: progress.value }));

  const save = async (another: boolean) => {
    if (!targetGroupId || !payerId) return;
    const result = validateForm({
      type: "expense",
      amountText: amountVnd ? minorToInputText(amountVnd, currency.minorDigits) : "",
      currency,
      categoryId: effectiveCategoryId,
      note: name,
      occurredAt,
      photoUri: photoUri ? keepPhoto(photoUri) : null,
      groupId: targetGroupId,
    });
    if (!result.ok) {
      haptics.error();
      setError(result.errors.amount ? "amount" : "category");
      return;
    }
    if (!draft.ok) return;
    haptics.light();
    setError(null);
    if (isEdit && expenseId) {
      const patch: GroupExpensePatch = {
        amount: result.input.amount,
        categoryId: result.input.category_id,
        note: result.input.note,
        occurredAt: result.input.occurred_at,
        payerMemberId: payerId,
        splitMode: split.mode,
        shares: draft.shares,
        // Left out while it is unchanged: the repository then keeps the stored items.
        ...(itemBill !== edit?.itemBill ? { bill: itemBill } : {}),
      };
      await checkEdit({
        id: expenseId,
        groupId: targetGroupId,
        title: expenseTitle,
        edited: {
          paidBy: payerId,
          amount: result.input.amount,
          shares: Object.fromEntries(draft.preview.map((s) => [s.memberId, s.amount])),
        },
        save: async () => {
          try {
            await groupExpenses.updateGroupExpense(expenseId, patch);
          } catch {
            setError("save");
            return;
          }
          useExpenseChanges.getState().bump();
          useToast.getState().show(vi.addExpense.updated);
          onClose();
        },
      });
      return;
    }
    try {
      await groupExpenses.createGroupExpense(
        buildGroupExpenseInput(
          { ...result.input, group_id: targetGroupId },
          { payerMemberId: payerId, splitMode: split.mode, shares: draft.shares, bill: itemBill },
          photoUri ? "bill" : "manual",
        ),
      );
    } catch {
      setError("save");
      return;
    }
    useToast.getState().show(vi.addExpense.saved);
    if (another) {
      useAddExpenseDraft.getState().resetKeepGroup();
      setBaseline(draftSnapshot(useAddExpenseDraft.getState()));
    } else onClose();
  };

  const openItems = () => {
    itemsBefore.current = items;
    setItemsOpen(true);
  };
  const closeItems = () => {
    if (itemBill) setField("items", itemsBefore.current);
    setItemsOpen(false);
  };
  const applyItems = ({ bill, total, shares }: ItemSplitResult) => {
    if (!amountVnd) setAmountText(minorToInputText(total, currency.minorDigits));
    useAddExpenseDraft.getState().setSplit(
      splitFromItems(
        shares,
        members.map((m) => m.id),
        currency,
      ),
      bill,
    );
    setItemsOpen(false);
  };

  const groupCard = (
    <GroupCardPicker
      value={target}
      onChange={(t) => {
        // The split belongs to the members of the group it was made for.
        if (t.kind !== "group" || t.groupId !== targetGroupId) useAddExpenseDraft.getState().groupChanged();
        targetState.choose(t);
      }}
      groups={targetState.groups}
      lastUsedByGroup={targetState.lastUsedByGroup}
      memberCounts={targetState.memberCounts}
      now={targetState.now}
      disabled={isEdit}
    />
  );

  if (!targetState.loaded || (isEdit && !edit)) return null;

  return (
    <View style={styles.fill}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: sheetScrim }, backdropStyle]}>
        {/* bare-pressable-ok: modal backdrop, not a visual button */}
        <Pressable style={StyleSheet.absoluteFill} onPress={closeSheet} testID="add-expense-backdrop" />
      </Animated.View>
      {/* The amount pad is a keyboard of its own, so it never makes room for the soft one. */}
      <KeyboardInsetView
        enabled={!padShown}
        style={styles.root}
        pointerEvents="box-none"
        testID="add-expense-sheet"
        onLayout={(e) => setRootHeight(e.nativeEvent.layout.height)}
      >
        <Animated.View style={[styles.sheet, sheetStyle]} testID="add-expense-panel">
          <View
            style={styles.header}
            testID="add-expense-header"
            onLayout={(e) => setHeaderHeight(e.nativeEvent.layout.height)}
          >
            <GradientFill id="add-expense-grad" />
            <View style={styles.titleRow}>
              <Text style={styles.title} testID="add-expense-title">
                {isEdit ? vi.addExpense.editTitle : vi.addExpense.title}
              </Text>
              <PressableScale
                testID="close-button"
                accessibilityRole="button"
                accessibilityLabel={vi.txn.close}
                onPress={closeSheet}
                style={styles.close}
              >
                <CloseIcon color={colors.onPrimary} size={20} />
              </PressableScale>
            </View>
            {groupCard}
            {isEdit ? null : <ModeSwitcher mode={mode} onChange={(m) => useAddExpenseDraft.getState().setMode(m)} />}
          </View>

          {/* The form stays mounted behind the pad: its amount field keeps the focus, so a hardware keyboard still types. */}
          <View
            testID="add-expense-pane"
            style={padShown ? [styles.hiddenPane, { top: headerHeight, height: paneHeight }] : styles.pane}
            pointerEvents={padShown ? "none" : "auto"}
            accessibilityElementsHidden={padShown}
            importantForAccessibility={padShown ? "no-hide-descendants" : "auto"}
          >
            {mode === "manual" ? (
              <ManualPane
                currency={currency}
                top={
                  photoUri ? (
                    <BillPhotoCard
                      uri={photoUri}
                      notice={billNotice}
                      question={billQuestion}
                      onRetake={() => useAddExpenseDraft.getState().setMode("bill")}
                      onReread={() => useAddExpenseDraft.getState().rereadBill()}
                    />
                  ) : null
                }
                toCheck={toCheck}
                amountText={amountText}
                amountVnd={amountVnd}
                onAmountText={setAmountText}
                onOpenPad={() => {
                  // Coming from the name, the soft keyboard is still open and would cover the pad.
                  if (Keyboard.isVisible()) Keyboard.dismiss();
                  setPadOpen(true);
                }}
                name={name}
                onName={(t) => setField("name", t)}
                categories={list}
                categoryId={effectiveCategoryId}
                onCategory={(id) => {
                  setField("categoryId", id);
                  setField("categoryTouched", true);
                  if (error === "category") setError(null);
                }}
                members={members}
                payerId={payerId}
                onPayer={(id) => setField("payerMemberId", id)}
                splitMode={split.mode}
                splitCount={splitView.ticked.size}
                perPerson={draft.ok ? (draft.preview[0]?.amount ?? null) : null}
                splitProblem={amountVnd && members.length > 0 ? splitProblem(draft, currency) : null}
                byItem={!!itemBill}
                onOpenSplit={itemBill ? openItems : () => setSplitOpen(true)}
                occurredAt={occurredAt}
                onOpenTime={() => setTimeOpen(true)}
                error={error}
              />
            ) : mode === "bill" ? (
              <BillPane
                categories={list}
                currency={currency}
                groupName={target.kind === "group" ? target.name : null}
              />
            ) : (
              <VoicePane
                groupId={targetGroupId}
                groupName={target.kind === "group" ? target.name : null}
                currency={currency}
                members={members}
                categories={list}
                occurredAt={occurredAtDraft ?? startAt}
                available={paneHeight}
                onSaved={onClose}
              />
            )}
          </View>

          {padShown ? (
            <AmountPad
              text={amountText}
              onChange={setAmountText}
              currency={currency}
              onDone={closePad}
              available={paneHeight}
            />
          ) : null}
          {mode === "manual" && !padOpen ? (
            <View style={[styles.footer, { paddingBottom: footerPadding }]}>
              {isEdit ? (
                <PressableScale
                  testID="delete-button"
                  accessibilityRole="button"
                  onPress={() => {
                    if (!edit) return;
                    void requestDelete({
                      id: edit.row.id,
                      group_id: edit.row.group_id,
                      title: expenseTitle,
                      amount: edit.row.amount,
                    });
                  }}
                  style={styles.danger}
                >
                  <Text style={styles.dangerText}>{vi.addExpense.delete}</Text>
                </PressableScale>
              ) : photoUri ? (
                <PressableScale
                  testID="bill-items-button"
                  accessibilityRole="button"
                  accessibilityState={{ disabled: members.length === 0 }}
                  disabled={members.length === 0}
                  onPress={openItems}
                  style={[styles.secondary, members.length === 0 && styles.secondaryOff]}
                >
                  <Text style={[styles.secondaryText, members.length === 0 && styles.offText]}>
                    {vi.billItems.title}
                  </Text>
                </PressableScale>
              ) : (
                <PressableScale
                  testID="save-another-button"
                  accessibilityRole="button"
                  accessibilityState={{ disabled: !canSave }}
                  disabled={!canSave}
                  onPress={() => save(true)}
                  style={[styles.secondary, !canSave && styles.secondaryOff]}
                >
                  <Text style={[styles.secondaryText, !canSave && styles.offText]}>{vi.addExpense.saveAnother}</Text>
                </PressableScale>
              )}
              <GradientButton
                testID="save-button"
                label={
                  isEdit ? vi.addExpense.saveEdit : targetGroupId ? vi.addExpense.save : vi.txn.pickGroupToContinue
                }
                disabled={!canSave}
                onPress={() => save(false)}
                style={styles.primary}
              />
            </View>
          ) : null}
        </Animated.View>
      </KeyboardInsetView>
      <SplitSheet
        visible={splitOpen}
        amount={amountVnd}
        members={members}
        form={split}
        view={splitView}
        currency={currency}
        rateX10000={rateX10000}
        onChange={(next) => useAddExpenseDraft.getState().setSplit(next)}
        onClose={() => setSplitOpen(false)}
      />
      {deletePopup}
      {guard.popup}
      {editPopup}
      <BillItemsSheet
        visible={itemsOpen}
        amount={amountVnd}
        members={members}
        form={items ?? NO_ITEMS}
        groupCard={groupCard}
        currency={currency}
        rateX10000={rateX10000}
        onChange={(next) => setField("items", next)}
        onUse={applyItems}
        onStop={
          itemBill
            ? () => {
                useAddExpenseDraft.getState().setSplit(EQUAL_SPLIT);
                setItemsOpen(false);
              }
            : undefined
        }
        onClose={closeItems}
      />
      {timeOpen ? (
        <DateTimeField
          value={occurredAt}
          onChange={(d) => setField("occurredAt", d)}
          onClose={() => setTimeOpen(false)}
        />
      ) : null}
    </View>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    fill: { flex: 1 },
    root: { flex: 1, justifyContent: "flex-end" },
    sheet: {
      height: `${SHEET_SHARE * 100}%`,
      borderTopLeftRadius: radii.sheet,
      borderTopRightRadius: radii.sheet,
      backgroundColor: colors.background,
      overflow: "hidden",
    },
    header: { paddingTop: 12, paddingHorizontal: 20, paddingBottom: 14, gap: 10 },
    titleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
    title: { fontFamily: fontFamily.bold, fontSize: fontSize.title, color: colors.onPrimary },
    close: {
      width: 44,
      height: 44,
      borderRadius: 22,
      marginRight: -8,
      backgroundColor: headerButton,
      alignItems: "center",
      justifyContent: "center",
    },
    pane: { flex: 1 },
    hiddenPane: { position: "absolute", left: 0, right: 0, opacity: 0 },
    footer: {
      flexDirection: "row",
      gap: 10,
      paddingHorizontal: 20,
      paddingTop: 12,
      backgroundColor: colors.surface,
      borderTopWidth: 1,
      borderTopColor: colors.border,
    },
    primary: { flex: 1.4 },
    secondary: {
      flex: 1,
      height: 52,
      borderRadius: radii.button,
      borderWidth: 1.5,
      borderColor: colors.primary,
      backgroundColor: colors.surface,
      alignItems: "center",
      justifyContent: "center",
    },
    secondaryText: { fontFamily: fontFamily.semibold, fontSize: fontSize.body, color: colors.primary },
    secondaryOff: { borderColor: colors.neutral },
    offText: { color: colors.textMuted },
    danger: {
      flex: 1,
      height: 52,
      borderRadius: radii.button,
      borderWidth: 1.5,
      borderColor: colors.danger,
      alignItems: "center",
      justifyContent: "center",
    },
    dangerText: { fontFamily: fontFamily.semibold, fontSize: 16, color: colors.danger },
  });
