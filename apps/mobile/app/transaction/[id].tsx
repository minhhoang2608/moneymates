import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { Image, ScrollView, StyleSheet, Text, View } from "react-native";
import { PressableScale } from "@/components/PressableScale";
import { useExpenseDelete } from "@/components/expense/useExpenseDelete";

import { useRepositories } from "@/db/RepositoriesProvider";
import type { TransactionRow } from "@/db/repositories";
import { vi } from "@/i18n/vi";
import { formatVnd } from "@/lib/money";
import { formatDetailDateTime, qrDetails } from "@/lib/transaction/detail";
import { buildGroupSplitView, type GroupSplitView } from "@/lib/transaction/groupDetail";
import { signedAmountLabel } from "@/lib/transaction/form";
import { useExpenseChanges } from "@/stores/expenseChanges";
import { useMateFooter } from "@/stores/mateLayout";
import { fontFamily, fontSize, layout, radii } from "@/theme";
import { useTheme, type Theme } from "@/theme/ThemeProvider";
import { useThemedStyles } from "@/theme/useThemedStyles";

type Loaded = { txn: TransactionRow | null; categoryName: string; split: GroupSplitView | null } | null;

function Row({ label, value, last, testID }: { label: string; value: string; last?: boolean; testID: string }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={[styles.infoRow, !last && styles.infoDivider]}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue} testID={testID}>
        {value}
      </Text>
    </View>
  );
}

export default function TransactionDetailScreen() {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { transactions, categories, groups, groupExpenses } = useRepositories();
  const [data, setData] = useState<Loaded>(null);
  const version = useExpenseChanges((s) => s.version); // reload after Hoàn tác of a delete made in the edit sheet
  const onFooterLayout = useMateFooter();

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      Promise.all([transactions.getById(String(id)), categories.listByKind("expense")]).then(async ([txn, exp]) => {
        let split: GroupSplitView | null = null;
        if (txn?.group_id) {
          try {
            const [group, shares] = await Promise.all([groups.getGroup(txn.group_id), groupExpenses.getShares(txn.id)]);
            split = buildGroupSplitView(txn, group, shares);
          } catch {
            split = null; // group removed: show the plain transaction
          }
        }
        if (!alive) return;
        const cat = exp.find((c) => c.id === txn?.category_id);
        setData({ txn, categoryName: cat?.name ?? "", split });
      });
      return () => {
        alive = false;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [transactions, categories, groups, groupExpenses, id, version]),
  );

  const { request: requestDelete, popup: deletePopup } = useExpenseDelete({ onDeleted: () => router.back() });
  const confirmDelete = (txn: TransactionRow, title: string) =>
    void requestDelete({
      id: txn.id,
      group_id: txn.group_id,
      title,
      amount: txn.amount,
      caption: data?.split?.groupName,
    });

  const txn = data?.txn ?? null;
  const split = data?.split ?? null;
  const qr = qrDetails(txn?.qr_data);
  const title = txn ? txn.note || data?.categoryName || "" : "";
  const sourceLabel = txn ? (vi.history.sources[txn.source] ?? "") : "";

  return (
    <View style={styles.root} testID="screen-transaction-detail">
      <View testID="screen-header" style={[styles.header, { paddingTop: insets.top, height: 64 + insets.top }]}>
        <PressableScale
          testID="detail-back"
          accessibilityRole="button"
          accessibilityLabel={vi.detail.back}
          onPress={() => router.back()}
          style={styles.back}
        >
          <Text style={styles.backText}>‹</Text>
        </PressableScale>
        <Text style={styles.headerTitle}>{vi.detail.title}</Text>
        {txn ? (
          <PressableScale
            testID="detail-edit"
            accessibilityRole="button"
            onPress={() => router.push({ pathname: "/transaction/new", params: { transactionId: txn.id } })}
            style={styles.edit}
          >
            <Text style={styles.editText}>{vi.detail.edit}</Text>
          </PressableScale>
        ) : null}
      </View>

      {data && !txn ? (
        <Text style={styles.notFound} testID="detail-not-found">
          {vi.detail.notFound}
        </Text>
      ) : null}

      {txn ? (
        <>
          <ScrollView contentContainerStyle={styles.content}>
            <View style={styles.hero}>
              {split ? (
                <View style={styles.groupBadge}>
                  <Text style={styles.groupBadgeText} testID="detail-group-badge">
                    {vi.detail.groupBadge(split.groupName)}
                  </Text>
                </View>
              ) : null}
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{title.trim().slice(0, 1).toLocaleUpperCase("vi") || "?"}</Text>
              </View>
              <Text style={styles.heroTitle} testID="detail-title">
                {title}
              </Text>
              <Text
                style={[styles.amount, { color: txn.type === "expense" ? colors.danger : colors.primary }]}
                testID="detail-amount"
              >
                {signedAmountLabel(txn.type, txn.amount)}
              </Text>
            </View>

            <View style={styles.card}>
              <Row label={vi.detail.category} value={data?.categoryName ?? ""} testID="detail-category" />
              <Row label={vi.detail.time} value={formatDetailDateTime(txn.occurred_at)} testID="detail-time" />
              <Row
                label={vi.detail.entryMethod}
                value={qr ? `${sourceLabel} · ${qr.bank}` : sourceLabel}
                last={!qr && !txn.note}
                testID="detail-source"
              />
              {qr ? <Row label={vi.detail.payee} value={qr.payee} last={!txn.note} testID="detail-payee" /> : null}
              {txn.note ? <Row label={vi.detail.note} value={txn.note} last testID="detail-note" /> : null}
            </View>

            {split ? (
              <View style={styles.card} testID="detail-split">
                <Row label={vi.detail.payer} value={split.payerName} testID="detail-payer" />
                <Row
                  label={vi.detail.split}
                  value={vi.detail.splitSummary(split.modeLabel, split.count)}
                  testID="detail-split-mode"
                  last={split.rows.length === 0}
                />
                {split.rows.map((r, i) => (
                  <Row
                    key={r.memberId}
                    label={r.name}
                    value={formatVnd(r.amount)}
                    last={i === split.rows.length - 1}
                    testID={`detail-share-${r.memberId}`}
                  />
                ))}
              </View>
            ) : null}

            {txn.photo_uri ? (
              <Image testID="detail-photo" source={{ uri: txn.photo_uri }} style={styles.photo} resizeMode="cover" />
            ) : qr ? (
              <View style={[styles.card, styles.qrCard]} testID="detail-qr">
                <View style={styles.motif} />
                <View style={styles.qrText}>
                  <Text style={styles.qrTitle}>{vi.detail.qrScanned}</Text>
                  <Text style={styles.qrMessage}>{`${vi.detail.qrMessage}${qr.message}`}</Text>
                </View>
              </View>
            ) : null}
          </ScrollView>
          <View style={styles.footer} onLayout={onFooterLayout}>
            <PressableScale
              testID="detail-delete"
              accessibilityRole="button"
              onPress={() => confirmDelete(txn, title)}
              style={styles.delete}
            >
              <Text style={styles.deleteText}>{vi.detail.delete}</Text>
            </PressableScale>
          </View>
        </>
      ) : null}
      {deletePopup}
    </View>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.background },
    header: { height: 64, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 8 },
    back: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
    backText: { fontFamily: fontFamily.semibold, fontSize: 28, color: colors.text },
    headerTitle: { flex: 1, fontFamily: fontFamily.semibold, fontSize: fontSize.title, color: colors.text },
    edit: { paddingHorizontal: 12, height: 44, justifyContent: "center" },
    editText: { fontFamily: fontFamily.semibold, fontSize: fontSize.row, color: colors.primary },
    content: { paddingHorizontal: layout.screenPadding, paddingBottom: 120 + layout.mateClearance, gap: 14 },
    hero: { alignItems: "center", gap: 6, paddingVertical: 8 },
    groupBadge: {
      paddingHorizontal: 12,
      paddingVertical: 4,
      borderRadius: radii.card,
      backgroundColor: colors.primarySoft,
    },
    groupBadgeText: { fontFamily: fontFamily.semibold, fontSize: fontSize.caption, color: colors.primary },
    badge: {
      width: 56,
      height: 56,
      borderRadius: radii.card,
      backgroundColor: colors.primarySoft,
      alignItems: "center",
      justifyContent: "center",
    },
    badgeText: { fontFamily: fontFamily.bold, fontSize: 16, color: colors.primary },
    heroTitle: { fontFamily: fontFamily.semibold, fontSize: fontSize.row, color: colors.text },
    amount: { fontFamily: fontFamily.bold, fontSize: 30 },
    card: { backgroundColor: colors.surface, borderRadius: radii.card, paddingHorizontal: 16, paddingVertical: 4 },
    infoRow: { minHeight: 44, flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12 },
    infoDivider: { borderBottomWidth: 1, borderBottomColor: colors.divider },
    infoLabel: { fontFamily: fontFamily.regular, fontSize: fontSize.body, color: colors.textMuted },
    infoValue: {
      flex: 1,
      textAlign: "right",
      fontFamily: fontFamily.semibold,
      fontSize: fontSize.body,
      color: colors.text,
    },
    qrCard: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 14 },
    motif: { width: 56, height: 56, borderRadius: radii.sm, backgroundColor: colors.divider },
    qrText: { flex: 1, gap: 2 },
    qrTitle: { fontFamily: fontFamily.semibold, fontSize: fontSize.body, color: colors.text },
    qrMessage: { fontFamily: fontFamily.regular, fontSize: fontSize.caption, color: colors.textMuted },
    photo: { width: "100%", height: 220, borderRadius: radii.card, backgroundColor: colors.divider },
    notFound: {
      padding: 24,
      textAlign: "center",
      fontFamily: fontFamily.regular,
      fontSize: fontSize.body,
      color: colors.textMuted,
    },
    footer: {
      position: "absolute",
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: colors.surface,
      borderTopWidth: 1,
      borderTopColor: colors.border,
      paddingHorizontal: layout.screenPadding,
      paddingTop: 12,
      paddingBottom: 28,
    },
    delete: {
      height: 52,
      borderRadius: radii.button,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      alignItems: "center",
      justifyContent: "center",
    },
    deleteText: { fontFamily: fontFamily.semibold, fontSize: fontSize.row, color: colors.danger },
  });
