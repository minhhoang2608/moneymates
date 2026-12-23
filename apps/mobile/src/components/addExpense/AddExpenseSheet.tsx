import { useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { GradientFill } from "@/components/GradientButton";
import { CloseIcon } from "@/components/icons";
import { PressableScale } from "@/components/PressableScale";
import { GroupCardPicker } from "@/components/target/GroupCardPicker";
import { useTargetDefault } from "@/components/target/useTargetDefault";
import { DateTimeField } from "@/components/transaction/DateTimeField";
import { useRepositories } from "@/db/RepositoriesProvider";
import type { CategoryRow, GroupMember } from "@/db/repositories";
import { vi } from "@/i18n/vi";
import { suggestCategory } from "@/lib/category";
import { EQUAL_SPLIT, splitProblem, viewSplit } from "@/lib/group/splitForm";
import { interpretPadInput } from "@/lib/money";
import { durations, useReduceMotion } from "@/lib/motion";
import { haptics } from "@/lib/haptics";
import type { Clock } from "@/lib/target";
import { buildGroupExpenseInput, validateForm } from "@/lib/transaction/form";
import { useAddExpenseDraft } from "@/stores/addExpenseDraft";
import { useToast } from "@/stores/toast";
import { fontFamily, fontSize, radii } from "@/theme";
import type { Theme } from "@/theme/ThemeProvider";
import { useTheme } from "@/theme/ThemeProvider";
import { sheetScrim } from "@/theme/tokens";
import { useThemedStyles } from "@/theme/useThemedStyles";

import { AmountPad } from "./AmountPad";
import { ManualPane } from "./ManualPane";
import { ModePlaceholder } from "./ModePlaceholder";
import { ModeSwitcher } from "./ModeSwitcher";
import { SplitSheet } from "./SplitSheet";

const OFFSCREEN = 700;
const NO_MEMBERS: GroupMember[] = [];

type Props = {
  groupId?: string;
  /** Where "Thời gian" starts, for example the day picked on the Home calendar; the current time by default. */
  startAt?: Date;
  onClose: () => void;
  onVoice?: (groupId?: string) => void;
  onBill?: (groupId?: string) => void;
  clock?: Clock;
};

/** "Thêm chi tiêu" bottom sheet: group card, mode switcher and the Nhập tay form. */
export function AddExpenseSheet({ groupId, startAt, onClose, onVoice, onBill, clock }: Props) {
  // Fresh draft every time the sheet opens: reset synchronously, before the first render reads the store.
  useState(() => useAddExpenseDraft.getState().reset());
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  const { categories, groups, groupExpenses } = useRepositories();
  const targetState = useTargetDefault({ fromGroupId: groupId, clock });
  const { target } = targetState;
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
  const setField = useAddExpenseDraft((s) => s.setField);

  const [list, setList] = useState<CategoryRow[]>([]);
  const [loaded, setLoaded] = useState<{ groupId: string; members: GroupMember[] } | null>(null);
  // Members of the current target only: a stale list from a previously picked group is ignored.
  const members = loaded && loaded.groupId === targetGroupId ? loaded.members : NO_MEMBERS;
  const [padOpen, setPadOpen] = useState(false);
  const [splitOpen, setSplitOpen] = useState(false);
  const [timeOpen, setTimeOpen] = useState(false);
  const [error, setError] = useState<"amount" | "category" | "save" | null>(null);
  const [startTime] = useState(() => startAt ?? new Date());
  const occurredAt = occurredAtDraft ?? startTime;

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
    groups.getGroup(targetGroupId).then((g) => alive && setLoaded({ groupId: targetGroupId, members: g.members }));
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
  const effectiveCategoryId = categoryTouched ? categoryId : (suggestedId ?? categoryId ?? fallbackId);

  const payerId =
    members.find((m) => m.id === payerMemberId)?.id ?? (members.find((m) => m.isMe) ?? members[0])?.id ?? null;
  const splitView = viewSplit(
    split,
    members.map((m) => m.id),
    amountVnd,
  );
  const { draft } = splitView;
  const canSave = !!targetGroupId && !!payerId && draft.ok;

  const setAmountText = (t: string) => {
    setField("amountText", t);
    setField("amountVnd", interpretPadInput(t).vnd);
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
      amountText: amountVnd ? String(amountVnd) : "",
      categoryId: effectiveCategoryId,
      note: name,
      occurredAt,
      photoUri: null,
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
    try {
      await groupExpenses.createGroupExpense(
        buildGroupExpenseInput(
          { ...result.input, group_id: targetGroupId },
          { payerMemberId: payerId, splitMode: split.mode, shares: draft.shares },
          "manual",
        ),
      );
    } catch {
      setError("save");
      return;
    }
    useToast.getState().show(vi.addExpense.saved);
    if (another) useAddExpenseDraft.getState().resetKeepGroup();
    else onClose();
  };

  if (!targetState.loaded) return null;

  return (
    <View style={styles.root} testID="add-expense-sheet">
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: sheetScrim }, backdropStyle]}>
        {/* bare-pressable-ok: modal backdrop, not a visual button */}
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} testID="add-expense-backdrop" />
      </Animated.View>
      <Animated.View style={[styles.sheet, sheetStyle]} testID="add-expense-panel">
        <View style={[styles.header, { paddingTop: 16 }]}>
          <GradientFill id="add-expense-grad" />
          <View style={styles.titleRow}>
            <Text style={styles.title}>{vi.addExpense.title}</Text>
            <PressableScale
              testID="close-button"
              accessibilityRole="button"
              accessibilityLabel={vi.txn.close}
              onPress={onClose}
              style={styles.close}
            >
              <CloseIcon color={colors.onPrimary} size={20} />
            </PressableScale>
          </View>
          <ModeSwitcher mode={mode} onChange={(m) => useAddExpenseDraft.getState().setMode(m)} />
        </View>

        <View style={styles.groupCard}>
          <GroupCardPicker
            value={target}
            onChange={(t) => {
              // The split belongs to the members of the group it was made for.
              if (t.kind !== "group" || t.groupId !== targetGroupId) setField("split", EQUAL_SPLIT);
              targetState.choose(t);
            }}
            groups={targetState.groups}
            lastUsedByGroup={targetState.lastUsedByGroup}
            memberCounts={targetState.memberCounts}
            now={targetState.now}
          />
        </View>

        <View style={styles.pane}>
          {mode === "manual" ? (
            <ManualPane
              amountText={amountText}
              amountVnd={amountVnd}
              onAmountText={setAmountText}
              onOpenPad={() => setPadOpen(true)}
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
              splitProblem={amountVnd && members.length > 0 ? splitProblem(draft) : null}
              onOpenSplit={() => setSplitOpen(true)}
              occurredAt={occurredAt}
              onOpenTime={() => setTimeOpen(true)}
              error={error}
            />
          ) : (
            <ModePlaceholder kind={mode} onOpen={() => (mode === "voice" ? onVoice : onBill)?.(targetGroupId)} />
          )}
        </View>

        {mode === "manual" && padOpen ? (
          <AmountPad text={amountText} onChange={setAmountText} onDone={() => setPadOpen(false)} />
        ) : null}
        {mode === "manual" && !padOpen ? (
          <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 12) }]}>
            <PressableScale
              testID="save-another-button"
              accessibilityRole="button"
              accessibilityState={{ disabled: !canSave }}
              onPress={() => save(true)}
              style={[styles.secondary, !canSave && styles.disabled]}
            >
              <Text style={styles.secondaryText}>{vi.addExpense.saveAnother}</Text>
            </PressableScale>
            <PressableScale
              testID="save-button"
              accessibilityRole="button"
              accessibilityState={{ disabled: !canSave }}
              onPress={() => save(false)}
              style={[styles.primary, !canSave && styles.disabled]}
            >
              <Text style={styles.primaryText}>{targetGroupId ? vi.addExpense.save : vi.txn.pickGroupToContinue}</Text>
            </PressableScale>
          </View>
        ) : null}
      </Animated.View>
      <SplitSheet
        visible={splitOpen}
        amount={amountVnd}
        members={members}
        form={split}
        view={splitView}
        onChange={(next) => setField("split", next)}
        onClose={() => setSplitOpen(false)}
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
    root: { flex: 1, justifyContent: "flex-end" },
    sheet: {
      maxHeight: "92%",
      borderTopLeftRadius: radii.sheet,
      borderTopRightRadius: radii.sheet,
      backgroundColor: colors.background,
      overflow: "hidden",
    },
    header: { paddingHorizontal: 16, paddingBottom: 14, gap: 12 },
    titleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
    title: { fontFamily: fontFamily.semibold, fontSize: fontSize.title, color: colors.onPrimary },
    close: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
    groupCard: { paddingHorizontal: 16, paddingTop: 12 },
    pane: { flexShrink: 1 },
    footer: {
      flexDirection: "row",
      gap: 10,
      paddingHorizontal: 16,
      paddingTop: 12,
      backgroundColor: colors.surface,
      borderTopWidth: 1,
      borderTopColor: colors.border,
    },
    primary: {
      flex: 1.2,
      height: 52,
      borderRadius: radii.button,
      backgroundColor: colors.primary,
      alignItems: "center",
      justifyContent: "center",
    },
    primaryText: { fontFamily: fontFamily.semibold, fontSize: 16, color: colors.onPrimary },
    secondary: {
      flex: 1,
      height: 52,
      borderRadius: radii.button,
      backgroundColor: colors.primarySoft,
      alignItems: "center",
      justifyContent: "center",
    },
    secondaryText: { fontFamily: fontFamily.semibold, fontSize: 16, color: colors.primary },
    disabled: { opacity: 0.5 },
  });
