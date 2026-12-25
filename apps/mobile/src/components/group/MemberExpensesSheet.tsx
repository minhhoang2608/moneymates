import { FlatList, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { AnimatedSheet } from "@/components/AnimatedSheet";
import { PressableScale } from "@/components/PressableScale";

import type { MemberExpense } from "@/db/repositories";
import { vi } from "@/i18n/vi";
import { currencyOf } from "@/lib/currency";
import { formatMoney, vndLine } from "@/lib/money";
import { DualAmount } from "@/components/money/DualAmount";
import { fontFamily, fontSize, radii } from "@/theme";
import type { Theme } from "@/theme/ThemeProvider";
import { useTheme } from "@/theme/ThemeProvider";
import { useThemedStyles } from "@/theme/useThemedStyles";

const t = vi.groupSummary;

/** Rows mounted at first; the sheet shows about ten. */
export const MEMBER_INITIAL_ITEMS = 12;

/** Sheet cap as a share of the window height (a "%" would resolve against the content-sized parent). */
export const MEMBER_SHEET_MAX_RATIO = 0.7;

export function memberSheetMaxHeight(windowHeight: number): number {
  return Math.round(windowHeight * MEMBER_SHEET_MAX_RATIO);
}

export function MemberExpensesSheet({
  visible,
  name,
  expenses,
  categoryNames,
  rateX10000,
  onClose,
}: {
  visible: boolean;
  name: string;
  expenses: MemberExpense[];
  categoryNames: Map<string, string>;
  /** Group rate × 10 000: amounts get a "≈ …đ" line and one caption. */
  rateX10000?: number | null;
  onClose: () => void;
}) {
  const styles = useThemedStyles(makeStyles);
  const { height } = useWindowDimensions();
  return (
    <AnimatedSheet
      visible={visible}
      onClose={onClose}
      variant="sheet"
      testID="member-expenses-modal"
      backdropLabel={t.close}
    >
      <View style={[styles.sheet, { maxHeight: memberSheetMaxHeight(height) }]} testID="member-expenses-sheet">
        <Text style={styles.title}>{t.memberExpenses(name)}</Text>
        <FlatList
          testID="member-expenses-list"
          data={expenses}
          keyExtractor={(e) => e.transaction.id}
          initialNumToRender={MEMBER_INITIAL_ITEMS}
          windowSize={5}
          ListEmptyComponent={<Text style={styles.empty}>{t.empty}</Text>}
          ListFooterComponent={
            rateX10000 ? (
              <Text style={styles.empty} testID="member-expenses-caption">
                {t.fxSheetHint}
              </Text>
            ) : undefined
          }
          renderItem={({ item: e }) => {
            const x = e.transaction;
            const cur = currencyOf(x.currency);
            const shareVnd = e.myShare > 0 ? vndLine(e.myShare, cur, rateX10000) : null;
            const title = x.note || categoryNames.get(x.category_id) || "";
            return (
              <View style={styles.item} testID={`member-expense-${x.id}`}>
                <View style={styles.text}>
                  <Text style={styles.itemTitle}>{title}</Text>
                  <Text style={styles.meta}>
                    {x.occurred_at.slice(0, 10).split("-").reverse().join("/")}
                    {e.paidByMe ? ` · ${t.paidBy}` : ""}
                    {e.myShare > 0
                      ? ` · ${t.owedShare(formatMoney(e.myShare, cur))}${shareVnd ? ` ${shareVnd}` : ""}`
                      : ""}
                  </Text>
                </View>
                <DualAmount
                  amount={Number(x.amount)}
                  currency={x.currency}
                  rateX10000={rateX10000}
                  mainStyle={styles.amount}
                  testID={`member-expense-amount-${x.id}`}
                />
              </View>
            );
          }}
        />
        <PressableScale
          testID="member-expenses-close"
          accessibilityRole="button"
          style={styles.close}
          onPress={onClose}
        >
          <Text style={styles.closeText}>{t.close}</Text>
        </PressableScale>
      </View>
    </AnimatedSheet>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    sheet: {
      backgroundColor: colors.surface,
      borderTopLeftRadius: radii.sheet,
      borderTopRightRadius: radii.sheet,
      paddingHorizontal: 20,
      paddingTop: 16,
      paddingBottom: 28,
      borderTopWidth: 1,
      borderColor: colors.border,
    },
    title: { fontFamily: fontFamily.semibold, fontSize: fontSize.title, color: colors.text, marginBottom: 8 },
    empty: { paddingVertical: 12, fontFamily: fontFamily.regular, fontSize: fontSize.body, color: colors.textMuted },
    item: {
      minHeight: 56,
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      borderBottomWidth: 1,
      borderBottomColor: colors.divider,
    },
    text: { flex: 1, gap: 2 },
    itemTitle: { fontFamily: fontFamily.semibold, fontSize: fontSize.body, color: colors.text },
    meta: { fontFamily: fontFamily.regular, fontSize: fontSize.caption, color: colors.textMuted },
    amount: { fontFamily: fontFamily.semibold, fontSize: fontSize.body, color: colors.text },
    close: { height: 48, alignItems: "center", justifyContent: "center", marginTop: 8 },
    closeText: { fontFamily: fontFamily.semibold, fontSize: fontSize.row, color: colors.primary },
  });
