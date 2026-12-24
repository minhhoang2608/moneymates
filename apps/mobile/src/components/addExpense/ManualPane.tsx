import { useMemo, useState, type ReactNode } from "react";
import { ScrollView, StyleSheet, Text, TextInput, View } from "react-native";

import { useFormKeys } from "@/components/keyboard";
import { KeyboardScrollView } from "@/components/keyboard/KeyboardScrollView";
import { MemberAvatar, memberName } from "@/components/group/MemberAvatar";
import { PressableScale } from "@/components/PressableScale";
import type { BillField } from "@/api/parseBill";
import type { CategoryRow, GroupMember } from "@/db/repositories";
import { vi } from "@/i18n/vi";
import type { DraftMode } from "@/lib/group/splitDraft";
import { VND, type Currency } from "@/lib/currency";
import { formatMoney } from "@/lib/money";
import { formatTxnDateLabel } from "@/lib/transaction/form";
import { fontFamily, fontSize } from "@/theme";
import { useTheme, type Theme } from "@/theme/ThemeProvider";
import { useThemedStyles } from "@/theme/useThemedStyles";

type Props = {
  /** Shown above the amount, for example the bill photo. */
  top?: ReactNode;
  /** Fields read from a bill that the AI is not sure about. */
  toCheck?: BillField[];
  amountText: string;
  /** Currency of the group; VND when left out. */
  currency?: Currency;
  /** Minor units of the group currency (integer VND in a VND group). */
  amountVnd: number | null;
  onAmountText: (t: string) => void;
  onOpenPad: () => void;
  name: string;
  onName: (t: string) => void;
  categories: CategoryRow[];
  categoryId: string | null;
  onCategory: (id: string) => void;
  members: GroupMember[];
  payerId: string | null;
  onPayer: (id: string) => void;
  splitMode: DraftMode;
  /** How many people share, and what each pays in an equal split (null while the amount is invalid). */
  splitCount: number;
  perPerson: number | null;
  /** The split comes from the bill items. */
  byItem?: boolean;
  /** Shown in place of the summary while the split does not match the amount. */
  splitProblem: string | null;
  onOpenSplit: () => void;
  occurredAt: Date;
  onOpenTime: () => void;
  error?: "amount" | "category" | "save" | null;
};

function CheckTag({ field, toCheck }: { field: BillField; toCheck?: BillField[] }) {
  const styles = useThemedStyles(makeStyles);
  return toCheck?.includes(field) ? (
    <Text testID={`check-${field}`} style={[styles.checkTag, field !== "amount" && field !== "date" && styles.start]}>
      {vi.addExpense.checkAgain}
    </Text>
  ) : null;
}

/** The Nhập tay form: amount card, name, category chips, "Ai trả?" grid, split summary and time. */
/** Just above UIKit's 0.01 hit-test cut-off, so taps still reach the field while nothing is visible. */
const HIDDEN_INPUT_OPACITY = 0.011;

export function ManualPane(p: Props) {
  const cur = p.currency ?? VND;
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const keys = useFormKeys(["name"]);
  // The category passed in from outside (edit form, Mate/Voice/bill prefill) comes first, so it is never scrolled out of view.
  // A chip the user taps keeps its place: only an outside change moves the lead.
  const [lead, setLead] = useState<{ leadId: string | null; tapped: string | null }>({
    leadId: p.categoryId,
    tapped: null,
  });
  if (p.categoryId !== lead.leadId && p.categoryId !== lead.tapped) setLead({ leadId: p.categoryId, tapped: null });
  const leadId = lead.leadId;
  const ordered = useMemo(() => {
    const first = p.categories.find((c) => c.id === leadId);
    return first ? [first, ...p.categories.filter((c) => c.id !== leadId)] : p.categories;
  }, [p.categories, leadId]);
  const splitText =
    p.splitProblem ??
    (p.splitMode === "equal"
      ? vi.addExpense.splitEqual(p.splitCount, formatMoney(p.perPerson ?? 0, cur))
      : p.byItem
        ? vi.billItems.summary(p.splitCount)
        : vi.addExpense.splitOther(vi.splitSheet[p.splitMode], p.splitCount));
  return (
    <KeyboardScrollView contentContainerStyle={styles.body}>
      {p.top}
      <View style={[styles.card, styles.amountCard]} testID="amount-card">
        <Text
          testID="amount-preview"
          numberOfLines={1}
          adjustsFontSizeToFit
          style={[styles.amount, !p.amountVnd && styles.noAmount, p.error === "amount" && styles.errorText]}
        >
          {formatMoney(p.amountVnd ?? 0, cur)}
        </Text>
        <CheckTag field="amount" toCheck={p.toCheck} />
        {p.error === "amount" ? (
          <Text testID="amount-error" style={styles.errorCaption}>
            {vi.txn.amountError}
          </Text>
        ) : (
          <Text testID="amount-hint" style={styles.hint}>
            {vi.addExpense.tapToEdit}
          </Text>
        )}
        {/* The field covers the card without showing its raw digits: a tap opens the pad, and typing still works. Android can ignore a transparent text colour, so the view is also near-invisible. */}
        <TextInput
          testID="amount-input"
          value={p.amountText}
          onChangeText={p.onAmountText}
          onFocus={p.onOpenPad}
          showSoftInputOnFocus={false}
          accessibilityLabel={`${vi.txn.amount} ${formatMoney(p.amountVnd ?? 0, cur)}. ${vi.addExpense.tapToEdit}`}
          caretHidden
          contextMenuHidden
          autoCapitalize="none"
          autoCorrect={false}
          importantForAutofill="no"
          selectionColor="transparent"
          cursorColor="transparent"
          underlineColorAndroid="transparent"
          style={styles.amountInput}
        />
      </View>

      <CheckTag field="shop" toCheck={p.toCheck} />
      <TextInput
        testID="note-input"
        {...keys.field("name", { mode: "done-close" })}
        value={p.name}
        onChangeText={p.onName}
        placeholder={vi.addExpense.namePlaceholder}
        placeholderTextColor={colors.neutral}
        style={styles.nameInput}
      />

      <CheckTag field="category" toCheck={p.toCheck} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        {ordered.map((c) => {
          const active = c.id === p.categoryId;
          return (
            <PressableScale
              key={c.id}
              testID={`category-chip-${c.id}`}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => {
                setLead((l) => ({ ...l, tapped: c.id }));
                p.onCategory(c.id);
              }}
              style={[styles.chip, active && styles.chipActive]}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>{c.name}</Text>
            </PressableScale>
          );
        })}
      </ScrollView>
      {p.error === "category" ? <Text style={styles.errorCaption}>{vi.txn.categoryError}</Text> : null}

      <Text style={styles.groupLabel}>{vi.addExpense.whoPaid}</Text>
      <View testID="payer-picker" style={styles.grid}>
        {p.members.map((m) => {
          const active = m.id === p.payerId;
          return (
            <PressableScale
              key={m.id}
              testID={`payer-${m.id}`}
              accessibilityRole="button"
              accessibilityLabel={memberName(m)}
              accessibilityState={{ selected: active }}
              onPress={() => p.onPayer(m.id)}
              style={[styles.member, active && styles.memberActive]}
            >
              <MemberAvatar
                member={m}
                members={p.members}
                gradientId={`payer-avatar-${m.id}`}
                testID={`avatar-payer-${m.id}`}
              />
              <Text numberOfLines={1} style={[styles.memberText, active && styles.chipTextActive]}>
                {memberName(m)}
              </Text>
            </PressableScale>
          );
        })}
      </View>

      <View style={styles.card}>
        <PressableScale
          testID="split-row"
          accessibilityRole="button"
          accessibilityLabel={`${vi.addExpense.splitLabel}, ${splitText}`}
          onPress={p.onOpenSplit}
          style={styles.row}
        >
          <Text style={styles.rowLabel}>{vi.addExpense.splitLabel}</Text>
          <View style={styles.rowEnd}>
            <Text
              testID={p.splitProblem ? "split-problem" : "split-summary"}
              numberOfLines={1}
              style={[styles.rowValue, styles.shrink, !!p.splitProblem && styles.warning]}
            >
              {splitText}
            </Text>
            <Text style={[styles.rowValue, !!p.splitProblem && styles.warning]}>›</Text>
          </View>
        </PressableScale>
        <PressableScale
          testID="datetime-row"
          accessibilityRole="button"
          onPress={p.onOpenTime}
          style={[styles.row, styles.lastRow]}
        >
          <Text style={styles.rowLabel}>{vi.addExpense.time}</Text>
          <View style={styles.rowEnd}>
            <CheckTag field="date" toCheck={p.toCheck} />
            <Text style={[styles.rowValue, styles.shrink]}>{`${formatTxnDateLabel(p.occurredAt, new Date())} ›`}</Text>
          </View>
        </PressableScale>
      </View>
      {p.error === "save" ? (
        <Text testID="save-error" style={styles.errorCaption}>
          {vi.txn.saveError}
        </Text>
      ) : null}
    </KeyboardScrollView>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    body: { paddingVertical: 14, paddingHorizontal: 20, gap: 10 },
    card: {
      backgroundColor: colors.surface,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: colors.border,
      paddingHorizontal: 16,
    },
    amountCard: { paddingVertical: 10, alignItems: "center", gap: 2 },
    start: { alignSelf: "flex-start" },
    checkTag: {
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderRadius: 8,
      overflow: "hidden",
      backgroundColor: colors.warningBg,
      fontFamily: fontFamily.semibold,
      fontSize: fontSize.caption,
      color: colors.warningText,
    },
    groupLabel: { fontFamily: fontFamily.semibold, fontSize: fontSize.secondary, color: colors.textMuted },
    amount: { fontFamily: fontFamily.bold, fontSize: 32, letterSpacing: -0.5, color: colors.text },
    noAmount: { color: colors.textMuted },
    amountInput: {
      position: "absolute",
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      padding: 0,
      color: "transparent",
      backgroundColor: "transparent",
      fontSize: 1,
      opacity: HIDDEN_INPUT_OPACITY,
    },
    hint: { fontFamily: fontFamily.regular, fontSize: fontSize.caption, color: colors.textMuted },
    errorText: { color: colors.danger },
    errorCaption: { fontFamily: fontFamily.regular, fontSize: fontSize.caption, color: colors.danger },
    nameInput: {
      height: 48,
      paddingHorizontal: 16,
      borderRadius: 14,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      fontFamily: fontFamily.regular,
      fontSize: fontSize.body,
      color: colors.text,
    },
    chips: { gap: 8, paddingVertical: 2 },
    chip: {
      height: 44,
      paddingHorizontal: 14,
      borderRadius: 22,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      justifyContent: "center",
    },
    chipActive: { backgroundColor: colors.primarySoft, borderWidth: 1.5, borderColor: colors.primary },
    chipText: { fontFamily: fontFamily.regular, fontSize: fontSize.secondary, color: colors.text },
    chipTextActive: { fontFamily: fontFamily.semibold, color: colors.primary },
    grid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    member: {
      flexDirection: "row",
      gap: 6,
      width: "23%",
      height: 48,
      borderRadius: 14,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: 4,
    },
    memberActive: { backgroundColor: colors.primarySoft, borderWidth: 1.5, borderColor: colors.primary },
    memberText: { flexShrink: 1, fontFamily: fontFamily.regular, fontSize: fontSize.secondary, color: colors.text },
    row: {
      minHeight: 48,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      borderBottomWidth: 1,
      borderBottomColor: colors.divider,
    },
    lastRow: { borderBottomWidth: 0 },
    rowEnd: { flexShrink: 1, flexDirection: "row", alignItems: "center", gap: 4, marginLeft: 12 },
    shrink: { flexShrink: 1 },
    warning: { color: colors.warningText },
    rowLabel: { fontFamily: fontFamily.regular, fontSize: fontSize.body, color: colors.textMuted },
    rowValue: { fontFamily: fontFamily.semibold, fontSize: fontSize.body, color: colors.text },
  });
