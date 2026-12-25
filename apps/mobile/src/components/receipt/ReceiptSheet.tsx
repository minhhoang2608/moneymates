import { useEffect, useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";

import { KeyboardAccessoryBar, useFormKeys } from "@/components/keyboard";
import { KeyboardScrollView } from "@/components/keyboard/KeyboardScrollView";
import { AnimatedSheet } from "@/components/AnimatedSheet";
import { GradientButton, GradientFill } from "@/components/GradientButton";
import { PressableScale } from "@/components/PressableScale";
import { ReceiptTargetRow } from "@/components/receipt/ReceiptTargetRow";
import { useTargetDefault } from "@/components/target/useTargetDefault";
import { useRepositories } from "@/db/RepositoriesProvider";
import { vi } from "@/i18n/vi";
import { ExchangeRateField } from "@/components/group/ExchangeRateField";
import { useOwnCurrencies } from "@/hooks/useOwnCurrencies";
import { currencyOf } from "@/lib/currency";
import { payGroupRate } from "@/lib/payConfirm/form";
import { formatVnd, parseAmount } from "@/lib/money";
import { saveReceiptTransaction, type ReceiptDeps, type ReceiptDraft } from "@/lib/receipt/apply";
import { formatReceiptTime } from "@/lib/receipt/format";
import { useReceiptSheet, type ReceiptSheetState } from "@/stores/receiptSheet";
import { fontFamily, fontSize } from "@/theme";
import type { Theme } from "@/theme/ThemeProvider";
import { useTheme } from "@/theme/ThemeProvider";
import { useThemedStyles } from "@/theme/useThemedStyles";

/** "0123456789" → "0123 4567 89" (groups of 4, 4, rest). */
export function groupAccount(n: string): string {
  return n.replace(/(\d{4})(?=\d)/g, "$1 ").trim();
}

function Row({ label, last, children }: { label: string; last?: boolean; children: React.ReactNode }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={[styles.row, last ? null : styles.rowLine]}>
      <Text style={styles.label} testID="receipt-row-label">
        {label}
      </Text>
      <View style={styles.value}>{children}</View>
    </View>
  );
}

/** Small drawing of a receipt in the sheet header: grey lines and one brand-gradient line. */
function ReceiptThumb() {
  const styles = useThemedStyles(makeStyles);
  return (
    <View
      testID="receipt-thumb"
      style={styles.thumb}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <View style={styles.thumbLine} />
      <View style={styles.thumbAccent}>
        <GradientFill id="receiptThumb" />
      </View>
      <View style={styles.thumbLine} />
      <View style={[styles.thumbLine, { width: "80%" }]} />
      <View style={[styles.thumbLine, { width: "60%" }]} />
    </View>
  );
}

/** Bottom sheet shown over the current screen when a shared receipt matches no pending payment. */
export function ReceiptSheet({ onEdit }: { onEdit?: (draft: ReceiptDraft) => void }) {
  const current = useReceiptSheet((s) => s.current);
  const close = () => useReceiptSheet.getState().close();
  return (
    <AnimatedSheet
      visible={current !== null}
      onClose={close}
      variant="sheet"
      testID="receipt-sheet"
      backdropTestID="receipt-sheet-backdrop"
    >
      {current ? (
        <ReceiptSheetBody key={current.draft.uri + current.draft.occurredAt} current={current} onEdit={onEdit} />
      ) : null}
    </AnimatedSheet>
  );
}

function ReceiptSheetBody({ current, onEdit }: { current: ReceiptSheetState; onEdit?: (draft: ReceiptDraft) => void }) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const { groups, groupExpenses, categories } = useRepositories();
  const targetState = useTargetDefault();
  const { target } = targetState;
  const { draft, parsed, issuer } = current;
  const [amountText, setAmountText] = useState(draft.amount === null ? "" : String(draft.amount));
  const [recipient, setRecipient] = useState(draft.recipient);
  const [message, setMessage] = useState(draft.note);
  const [categoryName, setCategoryName] = useState<string>("");
  const [error, setError] = useState(false);
  const ownCurrencies = useOwnCurrencies();
  const targetGroupId = target.kind === "group" ? target.groupId : null;
  const targetGroup = targetGroupId ? targetState.groups.find((g) => g.id === targetGroupId) : undefined;
  // The typed rate belongs to the group it was typed for, so changing the group drops it.
  const [typedRate, setTypedRate] = useState<{ groupId: string; text: string } | null>(null);
  const rateText = typedRate && typedRate.groupId === targetGroupId ? typedRate.text : "";
  const setRateText = (text: string) => targetGroupId && setTypedRate({ groupId: targetGroupId, text });
  const rate = targetGroup ? payGroupRate(targetGroup, rateText) : null;

  useEffect(() => {
    let alive = true;
    categories
      .listByKind("expense")
      .then((rows) => {
        if (alive) setCategoryName(rows.find((c) => c.id === draft.categoryId)?.name ?? "");
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [draft.categoryId, categories]);

  const close = () => useReceiptSheet.getState().close();

  const amountEditable = draft.amount === null;
  const order = [
    ...(amountEditable ? ["amount"] : []),
    ...(parsed.recipient ? [] : ["recipient"]),
    ...(parsed.message ? [] : ["message"]),
  ];
  const keys = useFormKeys(order);
  const modeOf = (name: string) => (order[order.length - 1] === name ? "done-close" : "next");
  const parsedAmount = amountEditable
    ? (() => {
        const r = parseAmount(amountText);
        return r.ok ? r.vnd : null;
      })()
    : draft.amount;
  const edited = (): ReceiptDraft => ({
    ...draft,
    amount: parsedAmount,
    recipient: recipient.trim(),
    note: message.trim() || recipient.trim(),
  });

  const save = async () => {
    try {
      const g = targetGroup;
      await saveReceiptTransaction(
        { groups, groupExpenses } as unknown as ReceiptDeps,
        edited(),
        target.kind === "group" ? target.groupId : null,
        {
          rateX10000: rate?.rateX10000 ?? null,
          minorDigits: g ? currencyOf(g.currency, ownCurrencies.own).minorDigits : 0,
        },
      );
      close();
    } catch {
      setError(true);
    }
  };
  const edit = () => {
    const d = edited();
    close();
    onEdit?.(d);
  };

  const showAccount = parsed.accountNumber;
  return (
    <View style={styles.sheet} accessibilityViewIsModal>
      <KeyboardScrollView contentContainerStyle={styles.content} alwaysBounceVertical={false}>
        <View style={styles.handle} />
        <View style={styles.head}>
          <ReceiptThumb />
          <View style={styles.headText}>
            <Text style={styles.title}>{vi.receipt.sheetTitle}</Text>
            <Text style={styles.sub} testID="receipt-sheet-from">
              {issuer ? vi.receipt.from(issuer) : vi.receipt.fromUnknown}
            </Text>
          </View>
        </View>
        {targetGroup && rate?.needsField ? (
          <ExchangeRateField
            testIDPrefix="receipt-rate"
            currency={targetGroup.currency}
            value={rateText}
            onChangeText={setRateText}
          />
        ) : null}
        <View>
          <Row label={vi.receipt.amount}>
            {amountEditable ? (
              <TextInput
                testID="receipt-amount-input"
                {...keys.field("amount", { mode: modeOf("amount"), keyboardType: "numbers-and-punctuation" })}
                style={styles.input}
                value={amountText}
                onChangeText={setAmountText}
                placeholder={vi.receipt.amountPlaceholder}
                placeholderTextColor={colors.textMuted}
                keyboardType="numbers-and-punctuation"
              />
            ) : (
              <Text style={styles.amount} testID="receipt-amount">
                {formatVnd(draft.amount as number)}
              </Text>
            )}
          </Row>
          <Row label={vi.receipt.recipient}>
            {parsed.recipient ? (
              <Text style={styles.valueText} testID="receipt-recipient">
                {parsed.recipient}
              </Text>
            ) : (
              <TextInput
                testID="receipt-recipient-input"
                {...keys.field("recipient", { mode: modeOf("recipient") })}
                style={styles.input}
                value={recipient}
                onChangeText={setRecipient}
                placeholder={vi.receipt.recipientPlaceholder}
                placeholderTextColor={colors.textMuted}
              />
            )}
          </Row>
          {showAccount ? (
            <Row label={vi.receipt.account}>
              <Text style={styles.valueText} testID="receipt-account">
                {[parsed.bankName, groupAccount(showAccount)].filter(Boolean).join(" · ")}
              </Text>
            </Row>
          ) : null}
          <Row label={vi.receipt.message}>
            {parsed.message ? (
              <Text style={styles.valueText} testID="receipt-message">
                {parsed.message}
              </Text>
            ) : (
              <TextInput
                testID="receipt-message-input"
                {...keys.field("message", { mode: modeOf("message") })}
                style={styles.input}
                value={message}
                onChangeText={setMessage}
                placeholder={vi.receipt.messagePlaceholder}
                placeholderTextColor={colors.textMuted}
              />
            )}
          </Row>
          <Row label={vi.receipt.time} last>
            <Text style={styles.valueText} testID="receipt-time">
              {formatReceiptTime(draft.occurredAt)}
            </Text>
          </Row>
        </View>
        <KeyboardAccessoryBar keys={keys} />
        <ReceiptTargetRow target={targetState} categoryName={categoryName} />
        <View style={styles.notice} accessibilityRole="summary">
          <Text style={styles.noticeText} testID="receipt-no-match">
            {vi.receipt.noMatch}
            <Text style={styles.bold}>{categoryName}</Text>.
          </Text>
        </View>
        {error ? (
          <Text style={styles.error} testID="receipt-error">
            {vi.receipt.saveError}
          </Text>
        ) : null}
        <View style={styles.buttons}>
          <PressableScale
            testID="receipt-edit"
            accessibilityRole="button"
            style={[styles.btn, styles.ghost]}
            onPress={edit}
          >
            <Text style={styles.ghostText}>{vi.receipt.edit}</Text>
          </PressableScale>
          <GradientButton
            testID="receipt-save"
            label={target.kind === "group" ? vi.receipt.save : vi.txn.pickGroupToContinue}
            disabled={target.kind !== "group" || !(rate?.ok ?? true)}
            style={styles.flex}
            onPress={() => void save()}
          />
        </View>
        <PressableScale testID="receipt-skip" accessibilityRole="button" style={styles.skip} onPress={close}>
          <Text style={styles.skipText}>{vi.receipt.skip}</Text>
        </PressableScale>
      </KeyboardScrollView>
    </View>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    content: { gap: 14 },
    sheet: {
      flexShrink: 1,
      backgroundColor: colors.surface,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      paddingTop: 10,
      paddingHorizontal: 20,
      paddingBottom: 28,
    },
    handle: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: colors.border },
    head: { flexDirection: "row", alignItems: "center", gap: 12 },
    thumb: {
      width: 52,
      height: 68,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.background,
      paddingVertical: 8,
      paddingHorizontal: 7,
      gap: 5,
    },
    thumbLine: { height: 4, borderRadius: 2, backgroundColor: colors.neutral, opacity: 0.55 },
    thumbAccent: { height: 6, width: "70%", borderRadius: 2, overflow: "hidden" },
    headText: { flex: 1, gap: 2 },
    title: { fontFamily: fontFamily.semibold, fontSize: fontSize.title, color: colors.text },
    sub: { fontFamily: fontFamily.regular, fontSize: fontSize.secondary, color: colors.textMuted },
    row: { minHeight: 40, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
    rowLine: { borderBottomWidth: 1, borderBottomColor: colors.divider },
    label: { fontFamily: fontFamily.regular, fontSize: fontSize.secondary, color: colors.textMuted },
    value: { flex: 1, alignItems: "flex-end" },
    valueText: { fontFamily: fontFamily.semibold, fontSize: fontSize.body, color: colors.text, textAlign: "right" },
    amount: { fontFamily: fontFamily.bold, fontSize: fontSize.title, color: colors.text },
    input: {
      minWidth: 160,
      textAlign: "right",
      fontFamily: fontFamily.semibold,
      fontSize: fontSize.body,
      color: colors.text,
      paddingVertical: 6,
      paddingHorizontal: 0,
      includeFontPadding: false,
      textAlignVertical: "center",
    },
    notice: {
      backgroundColor: colors.background,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 14,
      paddingVertical: 12,
      paddingHorizontal: 14,
    },
    noticeText: { fontFamily: fontFamily.regular, fontSize: fontSize.secondary, lineHeight: 19, color: colors.text },
    bold: { fontFamily: fontFamily.bold },
    error: { fontFamily: fontFamily.regular, fontSize: fontSize.secondary, color: colors.danger },
    buttons: { flexDirection: "row", gap: 10 },
    flex: { flex: 1 },
    btn: { flex: 1, height: 52, borderRadius: 14, alignItems: "center", justifyContent: "center" },
    ghost: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
    ghostText: { fontFamily: fontFamily.semibold, fontSize: fontSize.row, color: colors.text },
    skip: { height: 44, alignItems: "center", justifyContent: "center" },
    skipText: { fontFamily: fontFamily.semibold, fontSize: fontSize.body, color: colors.textMuted },
  });
