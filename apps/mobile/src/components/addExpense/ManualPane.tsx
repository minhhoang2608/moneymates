import type { ReactNode } from "react";
import { ScrollView, StyleSheet, Text, TextInput, View } from "react-native";

import { PressableScale } from "@/components/PressableScale";
import type { BillField } from "@/api/parseBill";
import type { CategoryRow, GroupMember } from "@/db/repositories";
import { vi } from "@/i18n/vi";
import type { DraftMode } from "@/lib/group/splitDraft";
import { formatVnd } from "@/lib/money";
import { formatTxnDateLabel } from "@/lib/transaction/form";
import { fontFamily, fontSize, radii } from "@/theme";
import { useTheme, type Theme } from "@/theme/ThemeProvider";
import { useThemedStyles } from "@/theme/useThemedStyles";

type Props = {
  /** Shown above the amount, for example the bill photo. */
  top?: ReactNode;
  /** Fields read from a bill that the AI is not sure about. */
  toCheck?: BillField[];
  amountText: string;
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

const memberLabel = (m: GroupMember) => (m.isMe ? vi.groups.me : m.displayName);

function CheckTag({ field, toCheck }: { field: BillField; toCheck?: BillField[] }) {
  const styles = useThemedStyles(makeStyles);
  return toCheck?.includes(field) ? (
    <Text testID={`check-${field}`} style={styles.checkTag}>
      {vi.addExpense.checkAgain}
    </Text>
  ) : null;
}

/** The Nhập tay form: amount card, name, category chips, "Ai trả?" grid, split summary and time. */
export function ManualPane(p: Props) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const splitText =
    p.splitProblem ??
    (p.splitMode === "equal"
      ? vi.addExpense.splitEqual(p.splitCount, formatVnd(p.perPerson ?? 0))
      : p.byItem
        ? vi.billItems.summary(p.splitCount)
        : vi.addExpense.splitOther(vi.splitSheet[p.splitMode], p.splitCount));
  return (
    <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
      {p.top}
      <View style={styles.card}>
        <View style={styles.labelRow}>
          <Text style={styles.label}>{vi.txn.amount}</Text>
          <CheckTag field="amount" toCheck={p.toCheck} />
        </View>
        <TextInput
          testID="amount-input"
          value={p.amountText}
          onChangeText={p.onAmountText}
          onFocus={p.onOpenPad}
          showSoftInputOnFocus={false}
          placeholder="0"
          placeholderTextColor={colors.neutral}
          autoCapitalize="none"
          style={[styles.amountInput, p.error === "amount" && styles.errorText]}
        />
        {p.error === "amount" ? (
          <Text testID="amount-error" style={styles.errorCaption}>
            {vi.txn.amountError}
          </Text>
        ) : (
          <Text testID="amount-preview" style={styles.hint}>
            {p.amountVnd ? formatVnd(p.amountVnd) : vi.addExpense.tapToEdit}
          </Text>
        )}
      </View>

      <CheckTag field="shop" toCheck={p.toCheck} />
      <TextInput
        testID="note-input"
        value={p.name}
        onChangeText={p.onName}
        placeholder={vi.addExpense.namePlaceholder}
        placeholderTextColor={colors.neutral}
        style={styles.nameInput}
      />

      <CheckTag field="category" toCheck={p.toCheck} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        {p.categories.map((c) => {
          const active = c.id === p.categoryId;
          return (
            <PressableScale
              key={c.id}
              testID={`category-chip-${c.id}`}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => p.onCategory(c.id)}
              style={[styles.chip, active && styles.chipActive]}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>{c.name}</Text>
            </PressableScale>
          );
        })}
      </ScrollView>
      {p.error === "category" ? <Text style={styles.errorCaption}>{vi.txn.categoryError}</Text> : null}

      <Text style={styles.label}>{vi.addExpense.whoPaid}</Text>
      <View testID="payer-picker" style={styles.grid}>
        {p.members.map((m) => {
          const active = m.id === p.payerId;
          return (
            <PressableScale
              key={m.id}
              testID={`payer-${m.id}`}
              accessibilityRole="button"
              accessibilityLabel={memberLabel(m)}
              accessibilityState={{ selected: active }}
              onPress={() => p.onPayer(m.id)}
              style={[styles.member, active && styles.memberActive]}
            >
              <Text numberOfLines={1} style={[styles.memberText, active && styles.chipTextActive]}>
                {memberLabel(m)}
              </Text>
            </PressableScale>
          );
        })}
      </View>

      <View style={[styles.card, styles.rows]}>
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
    </ScrollView>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    body: { padding: 16, gap: 12 },
    card: {
      backgroundColor: colors.surface,
      borderRadius: radii.card,
      paddingHorizontal: 16,
      paddingVertical: 12,
      gap: 4,
    },
    rows: { paddingVertical: 2 },
    labelRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
    checkTag: {
      alignSelf: "flex-start",
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderRadius: 8,
      overflow: "hidden",
      backgroundColor: colors.warningBg,
      fontFamily: fontFamily.semibold,
      fontSize: fontSize.caption,
      color: colors.warningText,
    },
    label: { fontFamily: fontFamily.regular, fontSize: fontSize.secondary, color: colors.textMuted },
    amountInput: { padding: 0, fontFamily: fontFamily.bold, fontSize: 30, color: colors.text },
    hint: { fontFamily: fontFamily.regular, fontSize: fontSize.caption, color: colors.textMuted },
    errorText: { color: colors.danger },
    errorCaption: { fontFamily: fontFamily.regular, fontSize: fontSize.caption, color: colors.danger },
    nameInput: {
      height: 48,
      paddingHorizontal: 14,
      borderRadius: radii.input,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      fontFamily: fontFamily.regular,
      fontSize: fontSize.body,
      color: colors.text,
    },
    chips: { gap: 8, paddingVertical: 2 },
    chip: {
      height: 36,
      paddingHorizontal: 14,
      borderRadius: radii.chip,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      justifyContent: "center",
    },
    chipActive: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
    chipText: { fontFamily: fontFamily.regular, fontSize: fontSize.secondary, color: colors.text },
    chipTextActive: { fontFamily: fontFamily.semibold, color: colors.primary },
    grid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    member: {
      width: "23%",
      height: 44,
      borderRadius: radii.sm,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: 4,
    },
    memberActive: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
    memberText: { fontFamily: fontFamily.regular, fontSize: fontSize.secondary, color: colors.text },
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
