import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { PillSwitch } from "@/components/PillSwitch";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { GradientButton } from "@/components/GradientButton";
import { ChevronLeftIcon, ShareIcon } from "@/components/icons";
import { PressableScale } from "@/components/PressableScale";
import { SkeletonCard } from "@/components/Skeleton";
import { SummaryImage } from "@/components/summary/SummaryImage";
import { useRepositories } from "@/db/RepositoriesProvider";
import type { BankAccountRow, GroupSettlementSummary, GroupWithMembers } from "@/db/repositories";
import { currencyOf } from "@/lib/currency";
import type { VndSettlementItem } from "@/lib/settlement";
import { useShareView } from "@/hooks/useShareView";
import { vi } from "@/i18n/vi";
import { buildSummary } from "@/lib/summary";
import { useMateFooter } from "@/stores/mateLayout";
import { fontFamily, fontSize, layout, radii } from "@/theme";
import { useTheme, type Theme } from "@/theme/ThemeProvider";
import { useThemedStyles } from "@/theme/useThemedStyles";

const t = vi.shareSummary;

type Loaded = {
  group: GroupWithMembers;
  summary: GroupSettlementSummary;
  accounts: BankAccountRow[];
  /** Foreign groups with a rate: the VND settlement. */
  vnd: VndSettlementItem[] | null;
  /** Foreign group without a usable rate: nothing can be shared. */
  noRate: boolean;
} | null;

/** "Gửi tổng kết": preview of the summary image, the QR switch and the share button. */
export default function ShareSummaryScreen() {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const onFooterLayout = useMateFooter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const groupId = String(id);
  const { groups, settlements, bankAccounts } = useRepositories();
  /** undefined while loading, null when the group does not exist. */
  const [data, setData] = useState<Loaded | undefined>(undefined);
  const [withQr, setWithQr] = useState(true);
  const { ref: imageRef, sharing, share } = useShareView("moneymates-tong-ket");

  // Reloads on focus, so an account added from here shows up right after coming back.
  useFocusEffect(
    useCallback(() => {
      let alive = true;
      Promise.all([groups.getGroup(groupId), settlements.getGroupSummary(groupId), bankAccounts.listAccounts()])
        .then(async ([group, summary, accounts]): Promise<Loaded> => {
          if (!group) return null;
          const foreign = currencyOf(group.currency).code !== "VND";
          const result = foreign && group.exchange_rate ? await settlements.getVndSettlement(groupId) : null;
          const vnd = result?.kind === "vnd" ? result.items : null;
          return { group, summary, accounts, vnd, noRate: foreign && !vnd };
        })
        .catch(() => null)
        .then((loaded) => {
          if (alive) setData(loaded);
        });
      return () => {
        alive = false;
      };
    }, [groups, settlements, bankAccounts, groupId]),
  );

  // The group never sees "Tôi": the picture carries the user's name when there is one.
  const collectorName = data?.group.members.find((m) => m.isMe)?.displayName || vi.groups.me;
  const summary = useMemo(
    () =>
      data && !data.noRate
        ? buildSummary({
            groupName: data.group.name,
            members: data.group.members,
            summary: data.summary,
            account: data.accounts.find((a) => a.id === data.group.receiving_account_id),
            withQr,
            meLabel: collectorName,
            fx:
              data.vnd && data.group.exchange_rate
                ? { currency: currencyOf(data.group.currency), rateX10000: data.group.exchange_rate, vnd: data.vnd }
                : undefined,
          })
        : null,
    [data, withQr, collectorName],
  );

  const hasAccounts = (data?.accounts.length ?? 0) > 0;
  const fixAccount = () =>
    hasAccounts ? router.push({ pathname: "/group/edit", params: { id: groupId } }) : router.push("/bank-accounts");

  return (
    <View style={styles.root} testID="screen-share-summary">
      <View testID="screen-header" style={[styles.header, { paddingTop: insets.top, height: 64 + insets.top }]}>
        <PressableScale
          testID="share-summary-back"
          accessibilityRole="button"
          accessibilityLabel={vi.groupSummary.back}
          onPress={() => router.back()}
          style={styles.iconBtn}
        >
          <ChevronLeftIcon color={colors.text} size={22} />
        </PressableScale>
        <Text style={styles.title}>{t.title}</Text>
      </View>

      {data === null ? (
        <Text style={styles.notFound} testID="group-not-found">
          {vi.groupDetail.notFound}
        </Text>
      ) : null}
      {data === undefined ? (
        <View style={styles.content}>
          <SkeletonCard testID="share-summary-skeleton" />
        </View>
      ) : null}

      {data?.noRate ? (
        <View style={styles.content}>
          <View style={[styles.card, styles.suggestion]} testID="share-summary-no-rate">
            <Text style={styles.cardTitle}>{t.noRate}</Text>
            <Text style={styles.cardHint}>{t.noRateHint}</Text>
            <PressableScale
              testID="share-summary-add-rate"
              accessibilityRole="button"
              onPress={() => router.push({ pathname: "/group/edit", params: { id: groupId } })}
              style={styles.outlineBtn}
            >
              <Text style={styles.outlineText}>{vi.groupSummary.addRate}</Text>
            </PressableScale>
          </View>
        </View>
      ) : null}

      {summary ? (
        <>
          <ScrollView contentContainerStyle={styles.content}>
            {/* The opaque background fills the rounded corners of the captured picture. */}
            <View
              ref={imageRef}
              collapsable={false}
              accessibilityLabel={t.imageLabel}
              testID="summary-image"
              style={styles.capture}
            >
              <SummaryImage data={summary} collectorName={collectorName} />
            </View>

            {summary.missingAccount ? (
              <View style={[styles.card, styles.suggestion]} testID="share-summary-no-account">
                <Text style={styles.cardTitle}>{t.noAccount}</Text>
                <Text style={styles.cardHint}>{t.noAccountHint}</Text>
                <PressableScale
                  testID="share-summary-add-account"
                  accessibilityRole="button"
                  onPress={fixAccount}
                  style={styles.outlineBtn}
                >
                  <Text style={styles.outlineText}>{hasAccounts ? t.pickAccount : t.addAccount}</Text>
                </PressableScale>
              </View>
            ) : (
              <View style={[styles.card, styles.switchRow]}>
                <View style={styles.flex}>
                  <Text style={styles.cardTitle}>{t.withQr}</Text>
                  <Text style={styles.cardHint}>{t.withQrHint}</Text>
                </View>
                <PillSwitch
                  testID="share-summary-with-qr"
                  accessibilityLabel={t.withQr}
                  value={withQr}
                  onValueChange={setWithQr}
                />
              </View>
            )}
          </ScrollView>
          <View style={styles.footer} onLayout={onFooterLayout}>
            <GradientButton
              testID="share-summary-share"
              label={t.shareImage}
              icon={<ShareIcon color={colors.onPrimary} size={18} />}
              disabled={sharing}
              onPress={share}
            />
          </View>
        </>
      ) : null}
    </View>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.background },
    flex: { flex: 1, gap: 2 },
    header: { paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 8 },
    iconBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
    title: { flex: 1, fontFamily: fontFamily.semibold, fontSize: fontSize.title, color: colors.text },
    notFound: {
      padding: 24,
      textAlign: "center",
      fontFamily: fontFamily.regular,
      fontSize: fontSize.body,
      color: colors.textMuted,
    },
    content: { paddingHorizontal: layout.screenPadding, paddingBottom: 120 + layout.mateClearance, gap: 12 },
    capture: { backgroundColor: colors.background },
    card: { backgroundColor: colors.surface, borderRadius: radii.card, paddingHorizontal: 16, paddingVertical: 14 },
    switchRow: { flexDirection: "row", alignItems: "center", gap: 10 },
    suggestion: { gap: 6 },
    cardTitle: { fontFamily: fontFamily.semibold, fontSize: fontSize.body, color: colors.text },
    cardHint: { fontFamily: fontFamily.regular, fontSize: fontSize.caption, color: colors.textMuted },
    outlineBtn: {
      marginTop: 6,
      height: 44,
      borderRadius: radii.button,
      borderWidth: 1.5,
      borderColor: colors.primary,
      alignItems: "center",
      justifyContent: "center",
    },
    outlineText: { fontFamily: fontFamily.semibold, fontSize: fontSize.body, color: colors.primary },
    footer: {
      position: "absolute",
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: colors.surface,
      borderTopWidth: 1,
      borderTopColor: colors.border,
      paddingHorizontal: 20,
      paddingTop: 12,
      paddingBottom: 28,
    },
  });
