import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { Alert, ScrollView, StyleSheet, Text, View } from "react-native";
import { GradientButton } from "@/components/GradientButton";
import { ShareIcon } from "@/components/icons";
import { PressableScale } from "@/components/PressableScale";

import { QrPopup, type QrMode } from "@/components/group/QrPopup";
import { MemberExpensesSheet } from "@/components/group/MemberExpensesSheet";
import { PartialPaySheet, type PartialPayTarget } from "@/components/group/PartialPaySheet";
import { SettlementRow } from "@/components/group/SettlementRow";
import { useRepositories } from "@/db/RepositoriesProvider";
import type { BankAccountRow, GroupWithMembers, MemberExpense } from "@/db/repositories";
import { useMateFooter } from "@/stores/mateLayout";
import { vi } from "@/i18n/vi";
import { buildPaybackQr } from "@/lib/group/paybackQr";
import { rateLockedBy, toFxSummaryView, toSummaryView, type SummaryView } from "@/lib/group/summaryView";
import { haptics } from "@/lib/haptics";
import { currencyOf } from "@/lib/currency";
import { formatMoney, rateLine, vndLine } from "@/lib/money";
import { useExpenseChanges } from "@/stores/expenseChanges";
import { fontFamily, fontSize, layout, radii } from "@/theme";
import { useTheme, type Theme } from "@/theme/ThemeProvider";
import { useThemedStyles } from "@/theme/useThemedStyles";

const t = vi.groupSummary;

type Loaded = {
  group: GroupWithMembers | null;
  total: number;
  view: SummaryView;
  account: BankAccountRow | null;
  accountLabel: string | null;
  categoryNames: Map<string, string>;
  /** Foreign group with a rate: the Tổng kết shows both currencies. */
  fx: { rate: number; lockedBy: string | null } | null;
  /** Foreign group without a rate: original currency only, the collecting actions are locked. */
  noRate: boolean;
};

/** Table cells stay on one line (CSS `white-space: nowrap`) and shrink instead of wrapping or clipping. */
const oneLine = { numberOfLines: 1, adjustsFontSizeToFit: true, minimumFontScale: 0.8 } as const;

const EMPTY_VIEW: SummaryView = { rows: [], items: [], toCollect: 0 };

export default function GroupSummaryScreen() {
  const onFooterLayout = useMateFooter();
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const groupId = String(id);
  const { groups, groupExpenses, settlements, bankAccounts, categories } = useRepositories();
  const [data, setData] = useState<Loaded | null>(null);
  const [sheet, setSheet] = useState<{ memberId: string; name: string; expenses: MemberExpense[] } | null>(null);

  const version = useExpenseChanges((s) => s.version); // Mate saves over this page without a focus change
  const load = useCallback(async () => {
    let group: GroupWithMembers | null = null;
    try {
      group = await groups.getGroup(groupId);
    } catch {
      group = null;
    }
    if (!group)
      return {
        group: null,
        total: 0,
        view: EMPTY_VIEW,
        account: null,
        accountLabel: null,
        categoryNames: new Map(),
        fx: null,
        noRate: false,
      };
    const [total, summary, latestPayments, accounts, cats] = await Promise.all([
      groupExpenses.groupTotal(groupId),
      settlements.getGroupSummary(groupId),
      settlements.latestPayments(groupId),
      bankAccounts.listAccounts(),
      categories.listByKind("expense"),
    ]);
    const account = accounts.find((a) => a.id === group.receiving_account_id);
    const cur = currencyOf(group.currency);
    const rate = group.exchange_rate ?? null;
    const vnd = cur.code !== "VND" && rate ? await settlements.getVndSettlement(groupId) : null;
    const noRate = cur.code !== "VND" && (!rate || vnd?.kind === "no_rate");
    const fxView =
      vnd && vnd.kind === "vnd" && rate
        ? toFxSummaryView(group.members, summary, vnd.items, cur, rate, vi.groups.me, latestPayments)
        : null;
    const lockedBy = fxView ? rateLockedBy(latestPayments, group.members, vi.groups.me) : null;
    return {
      group,
      total,
      fx: fxView && rate ? { rate, lockedBy } : null,
      noRate,
      view: fxView ?? toSummaryView(group.members, summary, vi.groups.me, latestPayments, cur, { bareCells: noRate }),
      account: account ?? null,
      accountLabel: account ? `${account.bank_name} •••• ${account.account_no.slice(-4)}` : null,
      categoryNames: new Map(cats.map((c) => [c.id, c.name])),
    } satisfies Loaded;
  }, [groups, groupExpenses, settlements, bankAccounts, categories, groupId]);

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      load().then((d) => {
        if (alive) setData(d);
      });
      return () => {
        alive = false;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [load, version]),
  );

  const [pay, setPay] = useState<{ target: PartialPayTarget; open: boolean; seq: number } | null>(null);
  const closePay = () => setPay((p) => (p ? { ...p, open: false } : p));

  const savePayment = async (target: PartialPayTarget, amount: number) => {
    closePay();
    try {
      await settlements.markPaid(groupId, target.memberId, amount);
    } catch {
      haptics.error();
      Alert.alert(t.errorTitle, t.markPaidError);
    }
    setData(await load());
    useExpenseChanges.getState().bump(); // Home's "Còn được nhận" and the lists read payments
  };

  const undoPayment = async (paymentId: string) => {
    try {
      await settlements.undoPayment(paymentId);
      haptics.light();
    } catch {
      haptics.error();
      Alert.alert(t.errorTitle, t.undoError);
    }
    setData(await load());
    useExpenseChanges.getState().bump(); // Home's "Còn được nhận" and the lists read payments
  };

  const openMember = async (memberId: string, name: string) => {
    try {
      const expenses = await settlements.listMemberExpenses(groupId, memberId);
      setSheet({ memberId, name, expenses });
    } catch {
      Alert.alert(t.errorTitle, t.loadError);
    }
  };

  const [qr, setQr] = useState<{ memberId: string | null; mode: QrMode } | null>(null);
  const qrItem = qr?.memberId ? data?.view.items.find((i) => i.memberId === qr.memberId) : undefined;
  const qrMember = qr?.memberId ? data?.group?.members.find((m) => m.id === qr.memberId) : undefined;
  const qrGroupName = data?.group?.name ?? "";
  const noQr = { kind: "no_account" } as const;

  const group = data?.group ?? null;
  const view = data?.view ?? EMPTY_VIEW;
  const cur = currencyOf(group?.currency ?? "VND");
  const fx = data?.fx ?? null;
  const noRate = data?.noRate ?? false;
  const foreign = fx !== null || noRate;

  return (
    <View style={styles.root} testID="screen-group-summary">
      <View testID="screen-header" style={[styles.header, { paddingTop: insets.top, height: 64 + insets.top }]}>
        <PressableScale
          testID="summary-back"
          accessibilityRole="button"
          accessibilityLabel={t.back}
          onPress={() => router.back()}
          style={styles.iconBtn}
        >
          <Text style={styles.backText}>‹</Text>
        </PressableScale>
        <View style={styles.headerText}>
          <Text style={styles.title}>{t.title}</Text>
          {group ? (
            <Text style={styles.subtitle} testID="summary-subtitle">
              {`${group.name} · ${cur.code === "VND" ? formatMoney(data?.total ?? 0, cur) : t.people(group.members.length)}`}
            </Text>
          ) : null}
        </View>
      </View>

      {data && !group ? (
        <Text style={styles.notFound} testID="group-not-found">
          {vi.groupDetail.notFound}
        </Text>
      ) : null}

      {group ? (
        <>
          <ScrollView contentContainerStyle={styles.content}>
            {fx ? (
              <View style={[styles.card, styles.totalCard]} testID="summary-fx-total">
                <View style={styles.totalLeft}>
                  <Text style={styles.headText}>{t.totalSpent}</Text>
                  <Text style={styles.totalMain}>{formatMoney(data?.total ?? 0, cur)}</Text>
                  <Text style={styles.headText} testID="summary-total-vnd">
                    {vndLine(data?.total ?? 0, cur, fx.rate)}
                  </Text>
                </View>
                <View style={styles.totalRight}>
                  <Text style={styles.headText}>{t.rateTitle}</Text>
                  <Text style={styles.totalRate} testID="summary-rate">
                    {rateLine(cur, fx.rate)}
                  </Text>
                  {fx.lockedBy ? (
                    <Text style={styles.headText} testID="summary-rate-locked">
                      {t.rateLocked(fx.lockedBy)}
                    </Text>
                  ) : null}
                </View>
              </View>
            ) : null}
            {noRate ? (
              <View style={[styles.card, styles.totalCard]} testID="summary-norate-total">
                <View style={styles.totalLeft}>
                  <Text style={styles.headText}>{t.totalSpent}</Text>
                  <Text style={styles.totalMain}>{formatMoney(data?.total ?? 0, cur)}</Text>
                </View>
                <PressableScale
                  testID="summary-add-rate"
                  accessibilityRole="button"
                  accessibilityLabel={t.addRate}
                  onPress={() => router.push({ pathname: "/group/edit", params: { id: groupId } })}
                  style={styles.addRate}
                >
                  <Text style={styles.headText}>{t.noRate}</Text>
                  <Text style={styles.addRateText}>{t.addRate}</Text>
                </PressableScale>
              </View>
            ) : null}
            <View style={[styles.card, fx && styles.cardFx]}>
              <View style={[styles.grid, styles.gridHead, foreign && styles.gridHeadFx]} testID="summary-table">
                <Text style={[styles.cell1, foreign && styles.cell1Fx, styles.headText]}>
                  {fx || noRate ? cur.code : t.person}
                </Text>
                <Text style={[styles.cell, styles.headText, styles.right]}>{t.paid}</Text>
                <Text style={[styles.cell, styles.headText, styles.right]}>{t.owed}</Text>
                <Text style={[styles.cell2, styles.headText, styles.right]}>{t.balance}</Text>
              </View>
              {view.rows.map((r, i) => (
                <PressableScale
                  key={r.memberId}
                  testID={`summary-row-${r.memberId}`}
                  accessibilityRole="button"
                  onPress={() => openMember(r.memberId, r.name)}
                  style={[
                    styles.grid,
                    fx ? styles.gridRowFx : noRate ? styles.gridRowNoRate : null,
                    i < view.rows.length - 1 && styles.gridBorder,
                  ]}
                >
                  <Text style={[styles.cell1, foreign && styles.cell1Fx, styles.name]} numberOfLines={1}>
                    {r.name}
                  </Text>
                  <View style={styles.cell}>
                    <Text style={[styles.right, styles.num]} {...oneLine} testID={`summary-num-${r.memberId}-paid`}>
                      {r.paid}
                    </Text>
                    {r.paidVnd ? (
                      <Text style={[styles.right, styles.sub]} {...oneLine} testID={`summary-sub-${r.memberId}-paid`}>
                        {r.paidVnd}
                      </Text>
                    ) : null}
                  </View>
                  <View style={styles.cell}>
                    <Text style={[styles.right, styles.num]} {...oneLine} testID={`summary-num-${r.memberId}-owed`}>
                      {r.owed}
                    </Text>
                    {r.owedVnd ? (
                      <Text style={[styles.right, styles.sub]} {...oneLine} testID={`summary-sub-${r.memberId}-owed`}>
                        {r.owedVnd}
                      </Text>
                    ) : null}
                  </View>
                  <View style={styles.cell2}>
                    <Text
                      style={[
                        styles.right,
                        styles.balance,
                        r.tone === "positive" && styles.positive,
                        r.tone === "negative" && styles.negative,
                        r.tone === "zero" && styles.zero,
                      ]}
                      {...oneLine}
                      testID={`summary-num-${r.memberId}-balance`}
                    >
                      {r.balance}
                    </Text>
                    {r.balanceVnd ? (
                      <Text
                        style={[styles.right, styles.sub]}
                        {...oneLine}
                        testID={`summary-sub-${r.memberId}-balance`}
                      >
                        {r.balanceVnd}
                      </Text>
                    ) : null}
                  </View>
                </PressableScale>
              ))}
              <Text style={styles.hint}>{fx ? t.fxHint : t.hint}</Text>
            </View>

            <View style={styles.sectionHead}>
              <Text style={styles.sectionTitle}>{t.collectTo}</Text>
              {data?.accountLabel ? (
                <Text style={styles.account} testID="summary-account">
                  {data.accountLabel}
                </Text>
              ) : null}
            </View>
            <View style={styles.card}>
              {view.items.length === 0 ? (
                <Text style={styles.empty} testID="settle-empty">
                  {t.noSettlements}
                </Text>
              ) : null}
              {view.items.map((it, i) => (
                <SettlementRow
                  key={it.memberId}
                  item={it}
                  locked={noRate}
                  last={i === view.items.length - 1}
                  onQr={() => setQr({ memberId: it.memberId, mode: "member" })}
                  onMarkPaid={() =>
                    setPay((p) => ({
                      target: {
                        memberId: it.memberId,
                        name: it.name,
                        iPay: it.iPay,
                        remaining: it.amount,
                        original: it.remainingOriginal,
                      },
                      open: true,
                      seq: (p?.seq ?? 0) + 1,
                    }))
                  }
                  onUndo={(paymentId) => void undoPayment(paymentId)}
                />
              ))}
            </View>

            {foreign ? (
              <View style={styles.remainingFx} testID="summary-remaining-box">
                <Text style={styles.remainingFxLabel}>{t.remaining}</Text>
                <Text style={styles.remainingFxValue} testID="summary-remaining">
                  {fx ? formatMoney(view.toCollect, currencyOf("VND")) : formatMoney(view.toCollect, cur)}
                </Text>
                {fx ? (
                  <Text style={styles.remainingFxOriginal} testID="summary-remaining-original">
                    {view.toCollectOriginal}
                  </Text>
                ) : null}
              </View>
            ) : (
              <View style={styles.remaining}>
                <Text style={styles.remainingLabel}>{t.remaining}</Text>
                <Text style={styles.remainingValue} testID="summary-remaining">
                  {formatMoney(view.toCollect, cur)}
                </Text>
              </View>
            )}
          </ScrollView>
          <View style={styles.footer} onLayout={onFooterLayout}>
            <View style={styles.footerButtons}>
              <PressableScale
                testID="qr-group"
                accessibilityRole="button"
                accessibilityState={{ disabled: noRate }}
                disabled={noRate || undefined}
                style={[styles.outlineBtn, noRate && styles.lockedBtn]}
                onPress={() => {
                  if (!noRate) setQr({ memberId: null, mode: "group" });
                }}
              >
                <Text style={[styles.outlineText, noRate && styles.lockedText]}>{t.qrGroup}</Text>
              </PressableScale>
              <GradientButton
                testID="summary-send"
                label={t.sendSummary}
                icon={<ShareIcon color={colors.onPrimary} size={18} />}
                disabled={noRate}
                onPress={() => {
                  if (!noRate) router.push({ pathname: "/group/share-summary", params: { id: groupId } });
                }}
                style={[styles.sendBtn, noRate && styles.lockedBtn]}
                textStyle={noRate ? styles.lockedText : undefined}
              />
            </View>
            <Text style={styles.footerHint}>{noRate ? t.noRateHint : t.sendHint}</Text>
          </View>
        </>
      ) : null}

      <QrPopup
        visible={qr !== null && group !== null}
        memberName={qrMember && qrItem ? qrMember.displayName : null}
        memberQr={
          qrMember && qrItem
            ? buildPaybackQr({
                groupName: qrGroupName,
                account: data?.account,
                memberName: qrMember.displayName,
                amount: qrItem.amount,
              })
            : noQr
        }
        groupQr={buildPaybackQr({ groupName: qrGroupName, account: data?.account })}
        memberOriginal={qrItem?.remainingOriginal ?? null}
        initialMode={qr?.mode ?? "group"}
        onClose={() => setQr(null)}
        onAddAccount={() => {
          setQr(null);
          router.push("/bank-accounts");
        }}
      />
      <PartialPaySheet
        key={pay?.seq ?? 0}
        visible={pay?.open ?? false}
        target={pay?.target ?? null}
        onClose={closePay}
        onSave={(target, amount) => void savePayment(target, amount)}
      />
      <MemberExpensesSheet
        visible={sheet !== null}
        name={sheet?.name ?? ""}
        expenses={sheet?.expenses ?? []}
        categoryNames={data?.categoryNames ?? new Map()}
        rateX10000={fx?.rate ?? null}
        onClose={() => setSheet(null)}
      />
    </View>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.background },
    header: { height: 64, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 8 },
    iconBtn: { minWidth: 44, height: 44, alignItems: "center", justifyContent: "center" },
    backText: { fontFamily: fontFamily.semibold, fontSize: 28, color: colors.text },
    headerText: { flex: 1 },
    title: { fontFamily: fontFamily.semibold, fontSize: fontSize.title, color: colors.text },
    subtitle: { fontFamily: fontFamily.regular, fontSize: fontSize.caption, color: colors.textMuted },
    notFound: {
      padding: 24,
      textAlign: "center",
      fontFamily: fontFamily.regular,
      fontSize: fontSize.body,
      color: colors.textMuted,
    },
    content: { paddingHorizontal: layout.screenPadding, paddingBottom: 140 + layout.mateClearance, gap: 14 },
    card: { backgroundColor: colors.surface, borderRadius: radii.card, paddingHorizontal: 16, paddingVertical: 6 },
    grid: { flexDirection: "row", gap: 6, paddingVertical: 10 },
    gridHead: { paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.divider },
    gridBorder: { borderBottomWidth: 1, borderBottomColor: colors.divider },
    cardFx: { paddingTop: 4, paddingBottom: 8 },
    gridHeadFx: { paddingVertical: 7 },
    gridRowFx: { paddingVertical: 6, alignItems: "center" },
    gridRowNoRate: { paddingVertical: 9, alignItems: "center" },
    cell1: { flex: 1.1 },
    cell1Fx: { flex: 0.8 },
    cell: { flex: 1, alignItems: "flex-end", gap: 1, minWidth: 0 },
    cell2: { flex: 1.1, alignItems: "flex-end", gap: 1, minWidth: 0 },
    right: { textAlign: "right" },
    sub: { fontFamily: fontFamily.regular, fontSize: 11, color: colors.textMuted },
    totalCard: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 14, gap: 12 },
    totalLeft: { gap: 2 },
    totalRight: { gap: 2, alignItems: "flex-end" },
    totalMain: { fontFamily: fontFamily.bold, fontSize: fontSize.title, color: colors.text },
    totalRate: { fontFamily: fontFamily.semibold, fontSize: fontSize.body, color: colors.text },
    addRate: { minHeight: 44, alignItems: "flex-end", justifyContent: "center", gap: 2 },
    addRateText: { fontFamily: fontFamily.semibold, fontSize: fontSize.body, color: colors.primary },
    lockedBtn: { backgroundColor: colors.segmentBg, borderColor: colors.segmentBg },
    lockedText: { color: colors.textMuted },
    // FxSummary design: compact one-row pill (9x14, radius 14), baseline aligned, left aligned.
    remainingFx: {
      flexDirection: "row",
      alignItems: "baseline",
      flexWrap: "wrap",
      columnGap: 8,
      backgroundColor: colors.primarySoft,
      borderRadius: radii.button,
      paddingVertical: 9,
      paddingLeft: 14,
      // Keep the amounts left of the Mate button column.
      paddingRight: Math.max(14, layout.mateColumn - layout.screenPadding),
    },
    remainingFxLabel: { fontFamily: fontFamily.regular, fontSize: fontSize.secondary, color: colors.primary },
    // 16px per the FxSummary design (no matching token).
    remainingFxValue: { fontFamily: fontFamily.bold, fontSize: 16, color: colors.primary },
    remainingFxOriginal: { fontFamily: fontFamily.regular, fontSize: fontSize.caption, color: colors.primary },
    headText: { fontFamily: fontFamily.regular, fontSize: fontSize.caption, color: colors.textMuted },
    name: { fontFamily: fontFamily.semibold, fontSize: fontSize.secondary, color: colors.text },
    num: { fontFamily: fontFamily.regular, fontSize: fontSize.secondary, color: colors.text },
    balance: { fontFamily: fontFamily.bold, fontSize: fontSize.secondary },
    positive: { color: colors.primary },
    negative: { color: colors.danger },
    zero: { color: colors.textMuted },
    hint: { paddingTop: 8, fontFamily: fontFamily.regular, fontSize: fontSize.caption, color: colors.textMuted },
    sectionHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" },
    sectionTitle: { fontFamily: fontFamily.semibold, fontSize: fontSize.row, color: colors.text },
    account: { fontFamily: fontFamily.regular, fontSize: fontSize.caption, color: colors.textMuted },
    empty: { paddingVertical: 16, fontFamily: fontFamily.regular, fontSize: fontSize.body, color: colors.textMuted },
    remaining: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      backgroundColor: colors.primarySoft,
      borderRadius: radii.card,
      padding: 16,
      // Keep the amount left of the Mate button column so the floating button never covers it.
      paddingRight: layout.mateColumn - layout.screenPadding,
    },
    remainingLabel: { fontFamily: fontFamily.semibold, fontSize: fontSize.body, color: colors.primary },
    remainingValue: { fontFamily: fontFamily.bold, fontSize: fontSize.title, color: colors.primary },
    footer: {
      position: "absolute",
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: colors.surface,
      borderTopWidth: 1,
      borderTopColor: colors.divider,
      paddingHorizontal: 20,
      paddingTop: 12,
      paddingBottom: 28,
      gap: 6,
    },
    footerButtons: { flexDirection: "row", gap: 10 },
    sendBtn: { flex: 1.5 },
    outlineBtn: {
      flex: 1,
      height: 52,
      borderRadius: radii.button,
      borderWidth: 1.5,
      borderColor: colors.primary,
      alignItems: "center",
      justifyContent: "center",
    },
    outlineText: { fontFamily: fontFamily.semibold, fontSize: fontSize.row, color: colors.primary },
    footerHint: {
      textAlign: "center",
      fontFamily: fontFamily.regular,
      fontSize: fontSize.caption,
      color: colors.textMuted,
    },
  });
