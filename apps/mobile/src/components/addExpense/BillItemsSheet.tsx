import { useState, type ReactNode } from "react";
import { StyleSheet, Text, TextInput, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useFooterPadding } from "@/lib/useKeyboardInset";
import { useFormKeys, type FormKeys } from "@/components/keyboard";
import { KeyboardScrollView } from "@/components/keyboard/KeyboardScrollView";
import { AnimatedSheet } from "@/components/AnimatedSheet";
import { GradientButton, GradientFill } from "@/components/GradientButton";
import { MemberAvatar, memberName } from "@/components/group/MemberAvatar";
import { CloseIcon } from "@/components/icons";
import { PressableScale } from "@/components/PressableScale";
import type { ExpenseBillInput, GroupMember } from "@/db/repositories";
import { vi } from "@/i18n/vi";
import {
  addItem,
  ITEM_FEES,
  parsePrice,
  peopleOf,
  removeItem,
  togglePerson,
  updateItem,
  viewItems,
  type ItemForm,
  type ItemRow,
  type ItemSplitView,
} from "@/lib/bill/itemSplit";
import { haptics } from "@/lib/haptics";
import { VND, type Currency } from "@/lib/currency";
import { DualAmount } from "@/components/money/DualAmount";
import { formatMoney, minorToInputText, rateLine, vndLine } from "@/lib/money";
import { fontFamily, fontSize } from "@/theme";
import { useTheme, type Theme } from "@/theme/ThemeProvider";
import { headerButton } from "@/theme/tokens";
import { useThemedStyles } from "@/theme/useThemedStyles";

const t = vi.billItems;
/** Distance from the top of the screen, as in the design. */
const TOP = 56;

export type ItemSplitResult = {
  bill: ExpenseBillInput;
  total: number;
  shares: NonNullable<ItemSplitView["shares"]>;
};

type Props = {
  visible: boolean;
  /** The expense amount the items must add up to; null while the form has none. */
  amount: number | null;
  members: GroupMember[];
  form: ItemForm;
  groupCard: ReactNode;
  /** Currency of the group; VND when left out. */
  currency?: Currency;
  /** Group exchange rate × 10 000 (#878); no ≈ VND lines without it. */
  rateX10000?: number | null;
  onChange: (form: ItemForm) => void;
  onUse: (result: ItemSplitResult) => void;
  /** Goes back to an ordinary split; only while the expense is split by item. */
  onStop?: () => void;
  onClose: () => void;
};

/** "Chia theo món": who had what on the bill. Nothing reaches the expense until "Dùng cách chia này". */
export function BillItemsSheet({
  visible,
  amount,
  members,
  form,
  groupCard,
  currency = VND,
  rateX10000 = null,
  onChange,
  onUse,
  onStop,
  onClose,
}: Props) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const { height } = useWindowDimensions();
  const footerPadding = useFooterPadding(28);
  const [editingId, setEditingId] = useState<string | null>(null);
  const memberIds = members.map((m) => m.id);
  const view = viewItems(form, memberIds, amount);
  const { bill, shares, total, difference } = view;
  const shareOf = (id: string) => shares?.find((s) => s.memberId === id)?.amount ?? 0;
  const fees = ITEM_FEES.filter((fee) => form[fee] !== null);

  const order = form.items.flatMap((_, i) => [`name-${i}`, `price-${i}`]);
  const keys = useFormKeys(order);
  const lastItem = form.items.length - 1;

  const problem =
    view.withoutPrice.length > 0
      ? t.needPrice
      : difference !== 0 && amount
        ? (difference > 0 ? t.over : t.short)(
            formatMoney(Math.abs(difference), currency),
            formatMoney(amount, currency),
          )
        : null;

  return (
    <AnimatedSheet
      visible={visible}
      onClose={onClose}
      variant="sheet"
      testID="bill-items-modal"
      backdropTestID="bill-items-backdrop"
      backdropLabel={t.close}
    >
      <View
        style={[styles.sheet, { height: height - TOP }]}
        testID="bill-items-sheet"
        accessibilityViewIsModal
        accessibilityLabel={t.title}
      >
        <View style={styles.header}>
          <GradientFill id="bill-items-grad" />
          <View style={styles.titleRow}>
            <Text style={styles.title} accessibilityRole="header">
              {t.title}
            </Text>
            <PressableScale
              testID="bill-items-close"
              accessibilityRole="button"
              accessibilityLabel={t.close}
              onPress={onClose}
              style={styles.close}
            >
              <CloseIcon color={colors.onPrimary} size={20} />
            </PressableScale>
          </View>
          <View style={styles.groupCard}>{groupCard}</View>
        </View>

        <KeyboardScrollView style={styles.fill} contentContainerStyle={styles.body}>
          <View style={[styles.card, styles.itemsCard]}>
            {form.items.length === 0 ? (
              <Text style={styles.empty} testID="bill-items-empty">
                {t.empty}
              </Text>
            ) : null}
            {form.items.map((item, i) => (
              <Item
                key={item.id}
                item={item}
                index={i}
                keys={keys}
                isLast={i === lastItem}
                members={members}
                currency={currency}
                editing={editingId === item.id}
                onEdit={() => setEditingId(item.id)}
                onPatch={(patch) => onChange(updateItem(form, item.id, patch))}
                onToggle={(id) => {
                  haptics.selection();
                  onChange(togglePerson(form, item, id, memberIds));
                }}
                onRemove={() => {
                  haptics.light();
                  onChange(removeItem(form, item.id));
                }}
              />
            ))}
            <PressableScale
              testID="bill-item-add"
              accessibilityRole="button"
              onPress={() => {
                const next = addItem(form);
                onChange(next);
                setEditingId(next.items[next.items.length - 1].id);
              }}
              style={[styles.link, styles.rowBorder]}
            >
              <Text style={styles.linkText}>{t.add}</Text>
            </PressableScale>
          </View>

          <View style={[styles.card, styles.sharesCard]}>
            {fees.map((fee) => (
              <View key={fee} style={styles.feeRow} testID={`bill-fee-${fee}`}>
                <Text style={styles.feeText}>{fee === "discount" ? `${t[fee]} −` : `${t[fee]} `}</Text>
                <PriceInput
                  testID={`bill-fee-input-${fee}`}
                  keyProps={keys.field(`fee-${fee}`, { mode: "done-close" })}
                  label={t[fee]}
                  amount={form[fee]}
                  currency={currency}
                  onAmount={(v) => onChange({ ...form, [fee]: v ?? 0 })}
                  style={[styles.feeText, styles.feeInput]}
                />
                <Text style={styles.feeNote}>{t.feeNote}</Text>
              </View>
            ))}
            <View style={styles.grid}>
              {members.map((m) => (
                <View key={m.id} style={styles.share}>
                  <MemberAvatar member={m} members={members} gradientId={`bill-share-${m.id}`} />
                  <Text style={styles.shareName} numberOfLines={1}>
                    {memberName(m)}
                  </Text>
                  {shares ? (
                    <DualAmount
                      amount={shareOf(m.id)}
                      currency={currency.code}
                      rateX10000={rateX10000}
                      mainStyle={styles.shareAmount}
                      testID={`bill-share-${m.id}`}
                    />
                  ) : (
                    <Text style={styles.shareAmount} testID={`bill-share-${m.id}`}>
                      –
                    </Text>
                  )}
                </View>
              ))}
            </View>
          </View>

          {onStop ? (
            <PressableScale testID="bill-items-stop" accessibilityRole="button" onPress={onStop} style={styles.link}>
              <Text style={styles.linkText}>{t.stop}</Text>
            </PressableScale>
          ) : null}
        </KeyboardScrollView>

        <View style={[styles.footer, { paddingBottom: footerPadding }]}>
          {problem ? (
            <Text style={styles.problem} accessibilityRole="alert" testID="bill-items-problem">
              {problem}
            </Text>
          ) : null}
          {total && rateLine(currency, rateX10000) ? (
            <View style={styles.fxTotal}>
              <Text style={styles.fxText} testID="bill-items-rate">
                {rateLine(currency, rateX10000)}
              </Text>
              <Text style={styles.fxText} testID="bill-items-total-vnd">
                {vndLine(total, currency, rateX10000)}
              </Text>
            </View>
          ) : null}
          <GradientButton
            testID="bill-items-use"
            label={total ? t.useWithTotal(formatMoney(total, currency)) : t.use}
            disabled={!bill}
            onPress={() => {
              if (!bill || !shares || !total) return;
              haptics.light();
              onUse({ bill, total, shares });
            }}
          />
        </View>
      </View>
    </AnimatedSheet>
  );
}

function Item({
  item,
  index,
  keys,
  isLast,
  members,
  currency,
  editing,
  onEdit,
  onPatch,
  onToggle,
  onRemove,
}: {
  item: ItemRow;
  index: number;
  keys: FormKeys;
  isLast: boolean;
  members: GroupMember[];
  currency: Currency;
  /** The item typed in last shows "Xoá món". */
  editing: boolean;
  onEdit: () => void;
  onPatch: (patch: Partial<ItemRow>) => void;
  onToggle: (memberId: string) => void;
  onRemove: () => void;
}) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const people = peopleOf(
    item,
    members.map((m) => m.id),
  );
  const nobody = people.length === 0;
  const nameKeys = keys.field(`name-${index}`, { mode: "next" });
  const label = item.name.trim() || t.unnamed(index + 1);
  return (
    <View
      style={[styles.item, index > 0 && styles.rowBorder, nobody && styles.itemBad]}
      testID={`bill-item-${index}`}
      accessibilityLabel={label}
    >
      <View style={styles.itemHead}>
        <TextInput
          testID={`bill-item-name-${index}`}
          accessibilityLabel={t.nameOf(index + 1)}
          value={item.name}
          onChangeText={(name) => onPatch({ name })}
          {...nameKeys}
          onFocus={() => {
            nameKeys.onFocus();
            onEdit();
          }}
          placeholder={t.namePlaceholder}
          placeholderTextColor={colors.neutral}
          style={[styles.itemText, styles.itemName, nobody && styles.badText]}
        />
        <PriceInput
          testID={`bill-item-price-${index}`}
          label={t.priceOf(label)}
          amount={item.amount}
          currency={currency}
          onAmount={(amount) => onPatch({ amount })}
          onFocus={onEdit}
          keyProps={keys.field(`price-${index}`, { mode: isLast ? "done-close" : "next" })}
          style={[styles.itemText, styles.itemPrice, nobody && styles.badText]}
        />
      </View>
      <View style={styles.chips}>
        {members.map((m, j) => {
          const on = people.includes(m.id);
          return (
            <PressableScale
              key={m.id}
              testID={`bill-item-${index}-member-${j}`}
              accessibilityRole="checkbox"
              accessibilityLabel={`${label}, ${memberName(m)}`}
              accessibilityState={{ checked: on }}
              onPress={() => onToggle(m.id)}
              style={[styles.chip, on && styles.chipOn]}
            >
              <Text style={[styles.chipText, on && styles.chipTextOn]} numberOfLines={1}>
                {memberName(m)}
              </Text>
            </PressableScale>
          );
        })}
      </View>
      {nobody ? (
        <Text style={[styles.caption, styles.badText]} accessibilityRole="alert" testID={`bill-item-nobody-${index}`}>
          {t.choosePeople}
        </Text>
      ) : null}
      {editing ? (
        <PressableScale
          testID={`bill-item-remove-${index}`}
          accessibilityRole="button"
          accessibilityLabel={`${t.remove} ${label}`}
          onPress={onRemove}
          style={styles.remove}
        >
          <Text style={styles.removeText}>{t.remove}</Text>
        </PressableScale>
      ) : null}
    </View>
  );
}

/** Reads "120.000đ" at rest and keeps what the user types while focused. */
function PriceInput({
  testID,
  label,
  amount,
  currency,
  onAmount,
  onFocus,
  keyProps,
  style,
}: {
  keyProps: ReturnType<FormKeys["field"]>;
  testID: string;
  label: string;
  amount: number | null;
  currency: Currency;
  onAmount: (amount: number | null) => void;
  onFocus?: () => void;
  style: React.ComponentProps<typeof TextInput>["style"];
}) {
  const { colors } = useTheme();
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <TextInput
      testID={testID}
      accessibilityLabel={label}
      value={typed ?? (amount === null ? "" : formatMoney(amount, currency))}
      {...keyProps}
      onFocus={() => {
        keyProps.onFocus();
        setTyped((old) => old ?? (amount === null ? "" : minorToInputText(amount, currency.minorDigits)));
        onFocus?.();
      }}
      onChangeText={(text) => {
        setTyped(text);
        onAmount(parsePrice(text, currency));
      }}
      // A price that can't be read stays as typed, so the user sees what to fix.
      onBlur={() => amount !== null && setTyped(null)}
      placeholder={formatMoney(0, currency)}
      placeholderTextColor={colors.neutral}
      autoCapitalize="none"
      selectTextOnFocus
      style={style}
    />
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    fill: { flex: 1 },
    sheet: {
      flexShrink: 1,
      backgroundColor: colors.background,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      overflow: "hidden",
    },
    header: { paddingTop: 12, paddingHorizontal: 12, paddingBottom: 14, gap: 10 },
    titleRow: { flexDirection: "row", alignItems: "center", paddingHorizontal: 8 },
    title: { flex: 1, fontFamily: fontFamily.bold, fontSize: 18, color: colors.onPrimary },
    close: {
      width: 44,
      height: 44,
      borderRadius: 22,
      backgroundColor: headerButton,
      alignItems: "center",
      justifyContent: "center",
    },
    groupCard: { paddingHorizontal: 8 },
    body: { paddingVertical: 14, paddingHorizontal: 20, gap: 12 },
    card: { borderRadius: 16, backgroundColor: colors.surface, overflow: "hidden" },
    itemsCard: { paddingVertical: 2 },
    empty: { padding: 16, fontFamily: fontFamily.regular, fontSize: fontSize.body, color: colors.textMuted },
    item: { paddingVertical: 10, paddingHorizontal: 16, gap: 8 },
    itemBad: { backgroundColor: colors.warningBg },
    badText: { color: colors.warningText },
    rowBorder: { borderTopWidth: 1, borderTopColor: colors.divider },
    itemHead: { flexDirection: "row", alignItems: "center", gap: 8 },
    itemText: { padding: 0, fontFamily: fontFamily.semibold, fontSize: fontSize.body, color: colors.text },
    itemName: { flex: 1 },
    itemPrice: { minWidth: 96, textAlign: "right" },
    chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    chip: {
      minWidth: 44,
      maxWidth: "100%",
      height: 40,
      paddingHorizontal: 10,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      alignItems: "center",
      justifyContent: "center",
    },
    chipOn: { borderWidth: 1.5, borderColor: colors.primary, backgroundColor: colors.primarySoft },
    chipText: { fontFamily: fontFamily.regular, fontSize: fontSize.secondary, color: colors.textMuted },
    chipTextOn: { fontFamily: fontFamily.semibold, color: colors.primary },
    caption: { fontFamily: fontFamily.semibold, fontSize: fontSize.caption },
    remove: { minHeight: 44, alignSelf: "flex-start", justifyContent: "center" },
    removeText: { fontFamily: fontFamily.semibold, fontSize: fontSize.secondary, color: colors.danger },
    link: { minHeight: 48, alignItems: "center", justifyContent: "center" },
    linkText: { fontFamily: fontFamily.semibold, fontSize: fontSize.body, color: colors.primary },
    sharesCard: { paddingVertical: 14, paddingHorizontal: 16, gap: 10 },
    feeRow: { flexDirection: "row", alignItems: "center" },
    feeText: { fontFamily: fontFamily.regular, fontSize: fontSize.secondary, color: colors.textMuted },
    feeInput: { minWidth: 72, padding: 0 },
    feeNote: {
      flex: 1,
      textAlign: "right",
      fontFamily: fontFamily.regular,
      fontSize: fontSize.secondary,
      color: colors.textMuted,
    },
    grid: { flexDirection: "row", flexWrap: "wrap", rowGap: 8, justifyContent: "space-between" },
    share: { width: "48%", flexDirection: "row", alignItems: "center", gap: 8 },
    shareName: { flex: 1, fontFamily: fontFamily.regular, fontSize: fontSize.secondary, color: colors.text },
    shareAmount: { fontFamily: fontFamily.semibold, fontSize: fontSize.secondary, color: colors.text },
    fxTotal: { flexDirection: "row", justifyContent: "space-between" },
    fxText: { fontFamily: fontFamily.regular, fontSize: 12, color: colors.textMuted },
    footer: {
      gap: 10,
      paddingTop: 12,
      paddingHorizontal: 20,
      backgroundColor: colors.surface,
      borderTopWidth: 1,
      borderTopColor: colors.border,
    },
    problem: {
      borderRadius: 12,
      paddingVertical: 12,
      paddingHorizontal: 14,
      overflow: "hidden",
      backgroundColor: colors.warningBg,
      fontFamily: fontFamily.semibold,
      fontSize: fontSize.secondary,
      color: colors.warningText,
    },
  });
